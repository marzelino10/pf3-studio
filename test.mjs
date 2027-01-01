// Run with: node test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { X, LIMITS, neutral, tealAmber, curvePoints, buildGrid, applyGrid, buildPf3, readPf3, matchLook, cleanStyle, writeProject, readProject, matchPairs, readCube, sampleCube, matchCube, findProblems } from './core.js';

// The writer must reproduce the known-good Teal Amber v3 file exactly.
assert.equal(createHash('sha256').update(buildPf3(tealAmber())).digest('hex'), '957b340a62f001787f5af630a8b2fff43fbccb82f10b10d82ea13ab5e73cb638');

// Every setting survives a write and a read, at both ends of its range.
for (const end of [0, 1]) {
  const s = neutral(); s.name = 'Limits'; s.base = 'Fine Detail';
  for (const k in s.basic) s.basic[k] = LIMITS[k][end];
  s.axes = s.axes.map(() => ['hue', 'sat', 'light'].map(k => LIMITS[k][end])); for (const k in s.grade) s.grade[k] = LIMITS[k][end];
  const r = readPf3(buildPf3(s));
  assert.deepEqual([r.name, r.base, r.basic, r.axes, curvePoints(r)], [s.name, s.base, s.basic, s.axes, curvePoints(s)]);
  curvePoints(s).forEach(c => c.forEach((y, i) => assert(y >= (c[i - 1] ?? 0) && y <= 255)));
}
// Damaged files and bad input are refused.
const broken = buildPf3(neutral()); broken[5000] ^= 1; assert.throws(() => readPf3(broken), /checksum/); assert.throws(() => readPf3(new Uint8Array(10)));
assert.throws(() => buildPf3({ ...neutral(), name: '' })); assert.throws(() => buildPf3({ ...neutral(), name: 'é' }));

// Neutral settings leave a photo alone, and strength 0 switches a look off.
const ramp = Uint8ClampedArray.from({ length: 768 }, (_, i) => (i * 37) % 256), off = { ...tealAmber(), amount: 0 };
for (const s of [neutral(), off]) applyGrid(ramp, buildGrid(s), undefined, 3).forEach((v, i) => assert(Math.abs(v - ramp[i]) <= 1));

// Matching a warm look gives a warm style.
const warm = neutral(); warm.grade.temp = 80; const pic = Uint8ClampedArray.from({ length: 6000 }, (_, i) => (Math.floor(i / 3) * 7) % 256 + (i % 3) * 3);
const t = p => matchLook(Array(8).fill(p)).grade.temp; assert(t(applyGrid(pic, buildGrid(warm), undefined, 3)) > t(pic) + 10);
// Project files keep every slider, and bad ones are refused.
const proj = neutral(); proj.grade.temp = 33; proj.curve[2][4] = 2.5; proj.amount = 140; assert.deepEqual(readProject(writeProject(proj)), proj);
assert.equal(cleanStyle({ ...neutral(), amount: 9999 }).amount, 200);
for (const t of ['', '{}', 'null', '{"app":"pf3-studio","style":{}}', writeProject({ ...proj, base: 'toString' }), writeProject({ ...proj, axes: [] })]) assert.throws(() => readProject(t), /damaged/);

// A before/after pair gives the style back, even when part of the edit was retouched.
const W = 300, H = 200, photo = new Uint8ClampedArray(W * H * 4); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (let y = 0; y < H; y += 10) for (let x = 0; x < W; x += 10) { const l = rnd() * 255, c = [0, 1, 2].map(() => l + (rnd() - .5) * 140); for (let j = 0; j < 100; j++) photo.set([...c, 255], ((y + (j / 10 | 0)) * W + x + j % 10) * 4); }
const img = (data, w = W, h = H) => ({ data, w, h }), look = tealAmber(), edited = applyGrid(photo, buildGrid(look)), gap = (a, b) => a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) / a.length;
const same = m => gap(applyGrid(photo, buildGrid({ ...neutral(), curve: m.curve, axes: m.axes })), edited), start = gap(photo, edited);
let m = matchPairs([{ before: img(photo), after: img(edited) }]); console.log('pair: average miss', start.toFixed(2), '->', same(m).toFixed(2)); assert(same(m) < 1.5 && m.left < m.was / 4);
const touched = edited.slice(); touched.fill(255, 0, W * 4 * 16); m = matchPairs([{ before: img(photo), after: img(touched) }]); console.log('retouched pair:', same(m).toFixed(2)); assert(same(m) < start / 2);
m = matchPairs([{ before: img(photo), after: img(photo) }]); assert(m.curve.flat().concat(m.axes.flat()).every(v => Math.abs(v) <= 1));
assert.throws(() => matchPairs([{ before: img(photo), after: img(edited, H, W) }]), /shapes/); assert.throws(() => matchPairs([{ before: img(photo), after: img(photo.slice().reverse()) }]), /same photo/);

// LUTs: channel order, input range, 1D tables, damaged files, and an approximate match.
const cube = (n, f) => `TITLE "T"\n# note\nLUT_3D_SIZE ${n}\n` + Array.from({ length: n ** 3 }, (_, i) => f([i % n, (i / n | 0) % n, i / n / n | 0].map(v => v / (n - 1))).join(' ')).join('\r\n');
const close = (a, b) => a.forEach((v, i) => assert(Math.abs(v - b[i]) < 1e-9));
close(sampleCube(readCube(cube(5, c => c)), [.1, .5, .83]), [.1, .5, .83]); close(sampleCube(readCube(cube(2, ([r, g, b]) => [b, r, g])), [.1, .5, .9]), [.9, .1, .5]);
close(sampleCube(readCube('LUT_1D_SIZE 2\nDOMAIN_MAX 2 2 2\n0 0 0\n1 1 .5'), [1, 2, 1]), [.5, 1, .25]);
for (const t of ['', 'LUT_3D_SIZE 2\n0 0 0', 'LUT_3D_SIZE 999', 'LUT_1D_SIZE 2\n0 0 0\n1 x 1', 'LUT_1D_SIZE 2\nDOMAIN_MAX 0 0 0\n0 0 0\n1 1 1']) assert.throws(() => readCube(t), /can't be used/);
m = matchCube(readCube(cube(17, c => [...applyGrid(Float32Array.from(c, v => v * 255), buildGrid(look), new Float32Array(3), 3)].map(v => v / 255)))); console.log('LUT: average miss', m.was.toFixed(2), '->', m.left.toFixed(2)); assert(m.left < 2);

// Warnings point at damage the style causes, not at what was already in the photo.
const marks = s => { const src = Uint8ClampedArray.from({ length: 1024 }, (_, i) => i % 4 === 3 ? 255 : i >> 2); return findProblems(src, applyGrid(src, buildGrid(s)), s); };
assert.deepEqual(marks(neutral()).share, [0, 0, 0, 0]);
const hard = neutral(); hard.curve[0] = X.map(x => Math.max(0, Math.min(255, (x - 128) * 3 + 128)) - x); const h = marks(hard); assert(h.mask[30] === 1 && h.mask[225] === 2 && h.mask[128] === 4 && h.mask[0] === 0 && h.mask[255] === 0);
console.log('all checks passed');
