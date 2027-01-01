// Colour maths, .pf3 writer/reader and look matching. No DOM in here, so test.mjs can run it in Node.
import { MODEL } from './match-model.js';

export const X = [0, 16, 40, 72, 104, 136, 168, 200, 228, 255];           // tone-curve inputs (Canon allows 10 points)
export const BASES = { Standard: 0x81, Portrait: 0x82, Landscape: 0x83, Neutral: 0x84, Faithful: 0x85, 'Fine Detail': 0x88 };
export const AXES = ['Red', 'Yellow', 'Green', 'Cyan', 'Blue', 'Magenta'];
export const LIMITS = {                                                   // [min, max]
  contrast: [-4, 4], saturation: [-4, 4], tone: [-4, 4], strength: [0, 7], fineness: [1, 5], threshold: [1, 5],
  exposure: [-100, 100], highlights: [-100, 100], shadows: [-100, 100], blacks: [-100, 100], whites: [-100, 100],
  temp: [-100, 100], tint: [-100, 100], shadowTemp: [-100, 100], highTemp: [-100, 100],
  hue: [-30, 30], sat: [-50, 50], light: [-50, 50], amount: [0, 200],
};
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const zeros = n => Array(n).fill(0);

export const neutral = () => ({
  name: 'My Style', base: 'Standard', amount: 100,
  basic: { contrast: 0, saturation: 0, tone: 0, strength: 4, fineness: 2, threshold: 3 },
  grade: { exposure: 0, highlights: 0, shadows: 0, blacks: 0, whites: 0, temp: 0, tint: 0, shadowTemp: 0, highTemp: 0 },
  curve: [zeros(10), zeros(10), zeros(10), zeros(10)],                    // offsets from a straight line: all, R, G, B
  axes: AXES.map(() => [0, 0, 0]),                                        // hue, saturation, lightness
});
export const tealAmber = () => ({
  ...neutral(), name: 'Teal Amber Film v3',
  basic: { contrast: 0, saturation: 0, tone: 0, strength: 4, fineness: 5, threshold: 2 },
  curve: [zeros(10), ...[[15, 23, 40, 68, 101, 135, 164, 189, 209, 229], [15, 23, 41, 69, 102, 135, 164, 189, 209, 229], [15, 23, 41, 68, 101, 134, 163, 188, 208, 228]].map(c => c.map((y, i) => y - X[i]))],
  axes: [[5, -22, -3], [-7, -22, 0], [-30, -41, 0], [-8, -21, 0], [-30, -28, 0], [-5, -35, 0]],
});

// ---------- tone curve ----------
// A picture style has no white-balance or exposure field, so those sliders are folded into the R/G/B curves.
export function gradeAt(x, g, c) {
  const p = k => g[k] / 100, warm = [1, 0, -1][c], pink = [.5, -1, .5][c];
  let y = x ** 2 ** -p('exposure');
  y += .9 * p('shadows') * x * (1 - x) ** 3 + .9 * p('highlights') * x ** 3 * (1 - x);
  y += .2 * p('blacks') * (1 - x) ** 2 + .2 * p('whites') * x ** 2;
  const mid = x * (1 - x ** 5);                                           // leaves pure black and white neutral
  return y + .18 * warm * p('temp') * mid + .12 * pink * p('tint') * mid + .1 * warm * (p('shadowTemp') * (1 - x) ** 3 + p('highTemp') * x ** 3);
}
export function curvePoints(s) {                                          // -> three channels of ten 0..255 integers, never falling
  return [0, 1, 2].map(c => {
    let last = 0;
    return X.map((x, i) => {
      const off = gradeAt(x / 255, s.grade, c) * 255 - x + s.curve[0][i] + s.curve[c + 1][i];
      return last = clamp(Math.round(x + off * s.amount / 100), last, 255) + 0; // + 0 turns -0 into 0
    });
  });
}
const scaledAxes = s => s.axes.map(a => a.map((v, i) => clamp(Math.round(v * s.amount / 100), ...[LIMITS.hue, LIMITS.sat, LIMITS.light][i])));

function inverse(A) {                                                      // Gauss-Jordan with row swaps
  const n = A.length, M = A.map((r, i) => [...r, ...A.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; M[i] = M[i].map(v => v / d);
    M.forEach((R, r) => { if (r !== i && R[i]) { const f = R[i]; M[r] = R.map((v, j) => v - f * M[i][j]); } });
  }
  return M.map(r => r.slice(n));
}
// Canon joins the ten points with an interpolating quadratic B-spline. X never changes, so its weights are solved once.
const SPLINE = (() => {
  const x = X.map(v => v / 255), n = x.length, k = [0, 0, 0, ...x.slice(3).map((v, j) => (x[j] + v) / 2), 1, 1, 1];
  const B = (i, d, z) => d === 0 ? +(k[i] <= z && z < k[i + 1]) :
    (k[i + d] > k[i] ? (z - k[i]) / (k[i + d] - k[i]) * B(i, d - 1, z) : 0) +
    (k[i + d + 1] > k[i + 1] ? (k[i + d + 1] - z) / (k[i + d + 1] - k[i + 1]) * B(i + 1, d - 1, z) : 0);
  const row = z => z >= 1 ? [...zeros(n - 1), 1] : x.map((_, i) => B(i, 2, z));
  const M = inverse(x.map(row));
  return Array.from({ length: 256 }, (_, i) => { const b = row(i / 255); return x.map((_, j) => b.reduce((t, v, r) => t + v * M[r][j], 0)); });
})();
export function sampleCurve(points) {                                     // ten points -> 256 values in 0..1
  const out = new Float32Array(256); let next = 0;
  for (let i = 0; i < 256; i++) {
    const v = SPLINE[i].reduce((t, w, j) => t + w * points[j], 0) / 255;
    if (i > X[next]) next++;
    out[i] = Math.min(Math.max(i ? out[i - 1] : 0, v), 1, points[next] / 255); // held between neighbouring points
  }
  return out;
}

// ---------- six colour axes and basic settings, on one RGB triple in 0..1 ----------
const mix = new Float64Array(3);
function sixAxes(p, A) {
  const r = clamp(p[0], 0, 1), g = clamp(p[1], 0, 1), b = clamp(p[2], 0, 1), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-6) { p[0] = r; p[1] = g; p[2] = b; return; }
  let h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4, l = (mx + mn) / 2, s = d / (l >= .5 ? mx + mn : 2 - mx - mn);
  h = (h + 6) % 6;
  // Each colour blends into its neighbour over 40 degrees around the halfway hue.
  const near = Math.floor(h + .5), off = h - near, w = 1 / 3; let own = 1;
  if (Math.abs(off) > .5 - w) { const t = (.5 - Math.abs(off) + w) / (2 * w); own = t + (1 / (1 + Math.exp(-12 * (t - .5))) - t) / 6; }
  const a = A[near % 6], n = A[(near + (off > 0 ? 1 : 5)) % 6];
  for (let i = 0; i < 3; i++) mix[i] = a[i] * own + n[i] * (1 - own);
  h = (h + mix[0] / 60 + 6) % 6;
  l = clamp(l * Math.max(0, 1 + mix[2] / 100 * s), 0, 1);
  const sa = mix[1] / 100, room = l < .5 ? l / (1 - l) : (1 - l) / Math.max(l, 1e-9);
  s = clamp(s * Math.max(0, 1 + (sa > 0 ? sa * s * 5 : sa)), 0, room);
  const hi = l + (1 + Math.abs(2 * l - 1)) * s / 2, lo = 2 * l - hi, f = n => { const k = (n + h) % 6; return lo + (hi - lo) * (1 - clamp(Math.min(k, 4 - k), 0, 1)); };
  p[0] = f(5); p[1] = f(3); p[2] = f(1);
}
// ponytail: estimate only - Canon does not publish what one step does. Fit against real RP shots if it matters.
function basicSettings(p, b) {
  if (b.contrast) for (let i = 0; i < 3; i++) { const x = clamp(p[i], 0, 1); p[i] = x + b.contrast * .1 * 4 * (x - .5) * x * (1 - x) * 2; }
  if (!b.saturation && !b.tone) return;
  const y = .3 * p[0] + .59 * p[1] + .11 * p[2], k = 1 + b.saturation * .11;
  for (let i = 0; i < 3; i++) p[i] = clamp(y + (p[i] - y) * k, 0, 1);
  const mx = Math.max(...p), d = mx - Math.min(...p);
  if (b.tone && mx === p[0] && d) p[1] = clamp(p[1] + b.tone * .07 * d * (1 - Math.min(1, Math.abs((p[1] - p[2]) / d - .5) / .9)), 0, mx); // skin: - redder, + yellower
}
// The RP stores its colours as a 10x10x10 table, so the preview is drawn through the same coarse table.
export function buildGrid(s) {
  const cv = curvePoints(s).map(sampleCurve), A = scaledAxes(s), G = new Float32Array(3000), p = [0, 0, 0];
  const at = (c, i) => { const x = i / 9 * 255, j = Math.min(254, Math.floor(x)); return cv[c][j] + (cv[c][j + 1] - cv[c][j]) * (x - j); };
  for (let i = 0, o = 0; i < 10; i++) for (let j = 0; j < 10; j++) for (let k = 0; k < 10; k++, o += 3) {
    p[0] = at(0, i); p[1] = at(1, j); p[2] = at(2, k); sixAxes(p, A); basicSettings(p, s.basic); G.set(p, o);
  }
  return G;
}
// ponytail: CPU loop, ~50 ms for a 1.3 MP preview. Move to a WebGL 3D texture if previews need to be full size.
export function applyGrid(src, G, dst = new Uint8ClampedArray(src.length), step = 4) {
  const f = 9 / 255;
  for (let i = 0; i < src.length; i += step) {
    const r = src[i] * f, g = src[i + 1] * f, b = src[i + 2] * f, ri = r < 8 ? r | 0 : 8, gi = g < 8 ? g | 0 : 8, bi = b < 8 ? b | 0 : 8;
    const R = r - ri, Q = g - gi, B = b - bi, o = (ri * 100 + gi * 10 + bi) * 3;
    for (let c = 0; c < 3; c++) {
      const q = o + c, lo = (G[q] * (1 - B) + G[q + 3] * B) * (1 - Q) + (G[q + 30] * (1 - B) + G[q + 33] * B) * Q;
      const hi = (G[q + 300] * (1 - B) + G[q + 303] * B) * (1 - Q) + (G[q + 330] * (1 - B) + G[q + 333] * B) * Q;
      dst[i + c] = (lo * (1 - R) + hi * R) * 255;
    }
    if (step === 4) dst[i + 3] = src[i + 3];
  }
  return dst;
}

// ---------- .pf3 file ----------
// Layout: 12-byte header, then tagged big-endian records XORed with a fixed stream, ending in a byte-sum checksum.
const SEED = 'ssLXj8gNaAwrKeNdHkRM5PUBYysxTsfaOgr9eX9fHs3vIobKCXPdzCXQC0C9pJ4OIhagxwTDmFQyoUPQ66Ghd8aUGU5ugxRubzeTfLUmpYrUrQoDRvcV12CRGtVra3/InxNfjnrxB4poMYIrBLxL0fE98+N8oULqJa8PUzyjqW47YmY7iyANInj1x798GgvFfS4baIoDBm/VQSU1RWWgpvu7LGwEvsCOqrPrcyAu2cFDH1EPnedaJt7KSteggG7MqRRIbL1MEK9MOxALh+lDid0Gssa2uABn2Q1dzHHk8Rd1oDXy3t8tVYihmLjqb+N1dHrwpmmmoaHOzkb9wOh2Ip6kLxBlws0lKlO8iu1DZoOz8JT2WxHy62KPM2l9J8rKn5Q0soS8ocSUnXaJsDwgCAj5jztwyV0Hln2UuXRbAmqqnkc73cCkOqa+2PYYMDC5uVhYx8cMNuORwy4u6Oj7+1NTurre3iUnKkqX4SrlZ3mddKFlaAbUryw73hduixV1IWyETEwpKZeX5eVoMYNQPsacLzIrU308dYjngqgM6dnowtI33Nm3D/B3z3gSE4z40NiFW8tbONwG/LH9DAspqIhG2BK57PLE2FGoX46HQp9on61dYrdf9liToPgumv3wiBpdXd8Z4uJrh4m4PH/ZXbmKoNfbG6sXKR0UU1X9luwtEtfEPIH7kRjPOgIUPWzXORYUDBtnXZjC4ZyHPxW3+v85YK7/SjLARVua24zBsmBBpQ6EQjhyJQhZtaMfKE1FNzsEzNMgOMrzTNXPBsYynsisJ8JF7QJ698u5wILSO6gNbZJVQp6iRMwrM4PXOltLH/XBci1rDcpfXYJTL+uppTvwZjmLYA3JeBvHMny1nsXSLuxo1wM7bx5BkjVaZYik6rviaKJVFXaLD+u7IOzZFkNfNJ3gMfdkqGSYVM6AeMwHFE1siEysr6LvJKixAUOR3aiyCbbPADXZzF2AcapGF61HiO/eCS25iLeYleqTLXXjU/BRaWmMobDOsv39Cehpm9TFvOevw5bUqaWqiklDvh+zPZRbW/LyYmIzM31938o6lJSysry8xMSdnYmJPDxZCJWPj3BwXV2WlpSUdHQzAj+qYDM7nMBDOie+Kfa+MBW5GFg5x8o2NpGRRC7K6IP7WFM+unve3bcnMEou4XRHThdiiWUEBruvvzspF+GLSHWUbGycTLEpyJfo5fAxMVBQxnMv7jFThjw834ich3JMHFfqy7y6uagwV9y2cM81QwmFG8tJ8RQ4DAZusdkM03So/0Z9Ep/si8SpUSxfYIe/XGgPrcpivl+BWIygaC4r/QOJGuldwhkZ4uKHh7i4f3+oXYiK3txd8qKZQRGGa66Jaso=';
const HEADER = [0,0,48,0,80,83,80,0,0,6,161,67], SIZE = 434499;
let stream;
const xor = b => {
  if (!stream) {
    stream = new Uint8Array(SIZE); stream.set(Uint8Array.from(atob(SEED), c => c.charCodeAt(0)));
    for (let n = 1025; n < SIZE; n++) stream[n] = stream[n - 1025] ^ stream[n - 513] ^ stream[n - 512];
  }
  return b.map((v, i) => v ^ stream[i]);
};
const ints = (...v) => { const b = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((n, i) => b.setInt32(i * 4, n)); return new Uint8Array(b.buffer); };
const shorts = v => { const b = new DataView(new ArrayBuffer(v.length * 2)); v.forEach((n, i) => b.setUint16(i * 2, n)); return new Uint8Array(b.buffer); };
const text = (t, n) => { const b = new Uint8Array(n); b.set(new TextEncoder().encode(t)); return b; };
const blank = n => new Uint8Array(n);
export const nameError = n => !n.trim() ? 'Give the style a name' : !/^[\x20-\x7e]{1,31}$/.test(n) ? 'Use up to 31 plain English characters' : '';

export function buildPf3(s) {
  if (nameError(s.name)) throw new Error(nameError(s.name));
  if (!BASES[s.base]) throw new Error('Unknown base style');
  for (const [k, v] of Object.entries(s.basic)) if (!Number.isInteger(v) || v < LIMITS[k][0] || v > LIMITS[k][1]) throw new Error(`${k} is out of range`);
  const b = s.basic, straight = ints(...[0, 1, 2].flatMap(() => [2, 0, 0, 255, 255, ...zeros(20)]));
  const curve = ints(...curvePoints(s).flatMap(c => [10, ...X.flatMap((x, i) => [x, c[i]]), 0, 0, 0, 0]));
  const axes = ints(2, 6, ...scaledAxes(s).flatMap(([h, sa, l], i) => [5, 0, i * 60, 50, 50, 1, (i * 60 + 330) % 360, 0, 0, 2, (i * 60 + 30) % 360, 100, 100, 3,
    h, sa, l, 5, 20, 0, 0]));
  const matrix = ints(...Array.from({ length: 60 }, (_, i) => i === 0 || i === 21 || i === 42 ? 65536 : 0));
  const step = Array.from({ length: 33 }, (_, i) => Math.floor((i * 4095 + 16) / 32)), t = [12, 3, 33];
  for (const r of step) for (const g of step) for (const q of step) t.push(r, g, q);
  const table = shorts(t), none = ints(1, 0);
  const records = [                                                       // [id, kind, bytes]
    [0x1009, 3, shorts([BASES[s.base]])], [0x1030, 4, ints(b.strength)], [0x1031, 4, ints(b.contrast)], [0x1032, 4, ints(b.saturation)],
    [0x1033, 4, ints(b.tone)], [0x1034, 4, ints(b.fineness)], [0x1035, 4, ints(b.threshold)], [0x1002, 2, text(s.name, 32)], [0x100a, 2, blank(64)],
    [0x1021, 4, matrix], [0x1029, 4, matrix], [0x1019, 4, straight], [0x1018, 4, straight], [0x1065, 4, curve], [0x1061, 4, axes], [0x1062, 4, axes],
    [0x1023, 4, none], [0x102b, 4, none], [0x1008, 0xffff, blank(456)], [0x1012, 4, blank(4)], [0x1070, 3, table], [0x1071, 3, table],
    [0x100d, 2, text('UD ', 3)], [0x100c, 3, shorts([1])], [0x1011, 4, blank(4)], [0x1080, 4, blank(4)],
  ];
  const body = blank(SIZE), view = new DataView(body.buffer); let o = 0;
  const put = (id, kind, d) => { view.setUint16(o, id); view.setUint16(o + 2, kind); view.setUint32(o + 4, d.length); body.set(d, o + 8); o += 8 + d.length; };
  records.forEach(r => put(...r));
  put(0xfffe, 4, ints(body.reduce((x, v) => x + v, 0))); put(0xffff, 0xffff, blank(0));
  if (o !== SIZE) throw new Error('Internal error: wrong file size');
  const out = blank(SIZE + 12); out.set(HEADER); out.set(xor(body), 12); return out;
}

export function readPf3(file) {                                           // throws unless the file is complete and in the layout above
  const bad = () => { throw new Error('This .pf3 uses a layout the app does not know'); };
  if (file.length !== SIZE + 12 || HEADER.some((v, i) => file[i] !== v)) bad();
  const body = xor(file.subarray(12)), view = new DataView(body.buffer), R = {}; let o = 0, sum = 0;
  while (o + 8 <= SIZE) {
    const id = view.getUint16(o), n = view.getUint32(o + 4); if (id === 0xffff) break; if (o + 8 + n > SIZE) bad();
    if (id === 0xfffe) { if (view.getUint32(o + 8) !== sum) throw new Error('This .pf3 is damaged: its checksum is wrong'); R.checked = true; }
    else { R[id] = new DataView(body.buffer, o + 8, n); for (let i = o; i < o + 8 + n; i++) sum += body[i]; }
    o += 8 + n;
  }
  const int = (id, i = 0) => R[id].getInt32(i * 4), s = neutral();
  if (!R.checked || [0x1009, 0x1002, 0x1030, 0x1031, 0x1032, 0x1033, 0x1034, 0x1035, 0x1061, 0x1065].some(k => !R[k])) bad();
  s.base = Object.keys(BASES).find(k => BASES[k] === R[0x1009].getUint16(0)) ?? bad();
  s.name = new TextDecoder().decode(new Uint8Array(body.buffer, R[0x1002].byteOffset, 32)).replace(/\0.*$/s, '');
  ['strength', 'contrast', 'saturation', 'tone', 'fineness', 'threshold'].forEach((k, i) => s.basic[k] = clamp(int(0x1030 + i), ...LIMITS[k]));
  for (let c = 0; c < 3; c++) {
    const n = int(0x1065, c * 25); if (n < 2 || n > 12) bad();
    const px = Array.from({ length: n }, (_, i) => [int(0x1065, c * 25 + 1 + i * 2), int(0x1065, c * 25 + 2 + i * 2)]);
    s.curve[c + 1] = X.map(x => { let i = 1; while (i < n - 1 && px[i][0] < x) i++; const [a, b] = [px[i - 1], px[i]]; return Math.round(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])) - x; });
  }
  if (int(0x1061, 1) === 6) s.axes = AXES.map((_, i) => ['hue', 'sat', 'light'].map((k, j) => clamp(int(0x1061, 2 + i * 21 + 14 + j), ...LIMITS[k])));
  return s;
}

// ---------- look matching ----------
// There is no "before" for a look photo, so its colours are part look, part scene (a forest is green anyway). match-model.js
// holds how 25 colour measurements vary across 701 everyday photos and how each slider moves them. The solve below only
// trusts differences larger than that normal variation, which is why more look photos give a stronger, safer match.
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) > .04045 ? ((i + .055) / 1.055) ** 2.4 : i / 12.92);
export function oklab(rgb) {                                              // flat RGB bytes -> flat perceptual L, a, b
  const o = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const r = LIN[rgb[i]], g = LIN[rgb[i + 1]], b = LIN[rgb[i + 2]];
    const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
    o[i] = .2105 * l + .7936 * m - .0041 * s; o[i + 1] = 1.978 * l - 2.4286 * m + .4506 * s; o[i + 2] = .0259 * l + .7828 * m - .8087 * s;
  }
  return o;
}
export function measure(rgb) {                                            // one photo's pixels -> 25 numbers
  const o = oklab(rgb), n = o.length / 3, L = new Float32Array(n), cast = zeros(9), hue = zeros(12);
  for (let i = 0; i < n; i++) {
    const l = L[i] = o[i * 3], a = o[i * 3 + 1], b = o[i * 3 + 2], c = Math.hypot(a, b), k = l < .4 ? 0 : l < .7 ? 1 : 2, w = 1 / (1 + (c / .04) ** 2);
    cast[k] += w * a; cast[k + 3] += w * b; cast[k + 6] += w;            // tint of near-grey pixels in shadows, mids, highlights
    const h = (Math.atan2(b, a) / Math.PI * 6 + 12) % 12, j = h | 0; hue[j] += c * (1 - h + j) / n; hue[(j + 1) % 12] += c * (h - j) / n;
  }
  L.sort();
  return [...[.01, .1, .25, .5, .75, .9, .99].map(q => L[q * (n - 1) | 0]), ...[0, 1, 2, 3, 4, 5].map(i => cast[i] / (cast[i % 3 + 6] + n * .03) * 5), ...hue.map(v => Math.sqrt(v + 1e-4))];
}
export const KNOBS = [...Object.keys(neutral().grade).map(k => s => [s.grade, k, 100]), ...AXES.flatMap((_, i) => [s => [s.axes[i], 0, 30], s => [s.axes[i], 1, 50]])];
export function matchLook(photos, M = MODEL) {                            // photos: one RGB byte array each -> { grade, axes }
  const x = photos.map(measure), k = Math.min(photos.length, M.cap), d = M.mean.map((m, j) => x.reduce((t, f) => t + f[j], 0) / x.length - m);
  const G = inverse(M.A.map((r, i) => r.map((v, j) => v * k + (i === j ? 1 / M.prior[i] ** 2 : 0)))), rhs = M.B.map(r => k * r.reduce((t, v, j) => t + v * d[j], 0));
  const s = neutral(); KNOBS.forEach((at, i) => { const [o, key, max] = at(s); o[key] = clamp(Math.round(G[i].reduce((t, v, j) => t + v * rhs[j], 0)), -max, max); });
  return { grade: s.grade, axes: s.axes };
}

// ---------- saved styles and project files ----------
export function cleanStyle(v) {                                           // JSON from storage or a file -> a complete, in-range style, or an error
  const bad = () => { throw new Error('This project file is damaged or not from PF3 Studio'); };
  const num = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : bad();
  if (!v || typeof v !== 'object' || typeof v.name !== 'string' || nameError(v.name) || !Object.hasOwn(BASES, v.base)) bad();
  const s = neutral(); s.name = v.name; s.base = v.base; s.amount = num(v.amount, ...LIMITS.amount);
  for (const k in s.basic) s.basic[k] = Math.round(num(v.basic?.[k], ...LIMITS[k]));
  for (const k in s.grade) s.grade[k] = num(v.grade?.[k], ...LIMITS[k]);
  s.curve = s.curve.map((c, i) => c.map((_, j) => num(v.curve?.[i]?.[j], -1e5, 1e5)));
  s.axes = s.axes.map((a, i) => a.map((_, j) => num(v.axes?.[i]?.[j], ...[LIMITS.hue, LIMITS.sat, LIMITS.light][j])));
  return s;
}
export const writeProject = s => JSON.stringify({ app: 'pf3-studio', version: 1, style: s }, null, 1);
export function readProject(t) {
  let v; try { v = JSON.parse(t); } catch { /* reported below */ }
  if (v?.app === 'pf3-studio' && v.version > 1) throw new Error('This project was saved by a newer version of PF3 Studio');
  return cleanStyle(v?.app === 'pf3-studio' ? v.style : null);
}

// ---------- fitting a style to known before -> after colours ----------
// Damped least squares on 30 curve points and 18 colour settings, run through the same table as the preview.
// The weak priors keep tones and colours that never appear in the samples close to unchanged.
export function fitStyle(src, dst) {                                      // flat RGB 0..255 -> { curve, axes, was, left }
  const n = src.length, N = 48, lim = [LIMITS.hue, LIMITS.sat, LIMITS.light], data = 1000 / n / 16;
  const style = v => { const s = neutral(); for (let i = 0; i < 30; i++) s.curve[1 + (i / 10 | 0)][i % 10] = v[i]; for (let i = 30; i < N; i++) s.axes[(i - 30) / 3 | 0][i % 3] = v[i]; return s; };
  const run = v => applyGrid(src, buildGrid(style(v)), new Float32Array(n), 3);
  const tidy = v => {                                                     // whole numbers, in range, curves never falling
    const out = v.map((x, i) => i < 30 ? x : clamp(Math.round(x), ...lim[i % 3])); curvePoints(style(out)).forEach((c, k) => c.forEach((y, i) => out[k * 10 + i] = y - X[i])); return out;
  };
  const P = Array.from({ length: N }, () => zeros(N));                    // prior: small values, smooth curves
  for (let i = 0; i < N; i++) P[i][i] = i < 30 ? 1 / 60 ** 2 : 1 / 20 ** 2;
  for (let c = 0; c < 3; c++) for (let i = 1; i < 9; i++) {
    const a = 3.2 / (X[i] - X[i - 1]), b = 3.2 / (X[i + 1] - X[i]), row = [[c * 10 + i - 1, a], [c * 10 + i, -a - b], [c * 10 + i + 1, b]];
    for (const [p, x] of row) for (const [q, y] of row) P[p][q] += x * y;
  }
  const err = out => out.reduce((t, x, i) => t + Math.abs(x - dst[i]), 0) / n;
  const cost = (v, out, c) => out.reduce((t, x, i) => t + c * c * Math.log1p(((x - dst[i]) / c) ** 2), 0) * data + v.reduce((t, x, i) => t + x * P[i].reduce((u, p, j) => u + p * v[j], 0), 0);
  let v = zeros(N), out = run(v), mu = .01; const was = err(out);
  for (let pass = 0; pass < 12; pass++) {
    const c = Math.max(20, 3 * Float32Array.from(out, (x, i) => Math.abs(x - dst[i])).sort()[n >> 1]); // larger misses are likely retouching or misalignment
    const J = v.map((x, i) => { const h = i >= 30 ? (x > 0 ? -3 : 3) : X[i % 10] + x > 250 ? -4 : 4, w = [...v]; w[i] += h; return run(w).map((y, k) => (y - out[k]) / h); });
    const W = out.map((x, i) => data / (1 + ((x - dst[i]) / c) ** 2));
    const H = J.map((a, i) => J.map((b, j) => { if (j > i) return 0; let t = P[i][j]; for (let k = 0; k < n; k++) t += W[k] * a[k] * b[k]; return t; }));
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) H[i][j] = H[j][i];
    const g = J.map((a, i) => { let t = -P[i].reduce((u, p, j) => u + p * v[j], 0); for (let k = 0; k < n; k++) t += W[k] * a[k] * (dst[k] - out[k]); return t; });
    const now = cost(v, out, c); let gain = 0;
    for (let tries = 0; tries < 5 && !gain; tries++) {
      const inv = inverse(H.map((r, i) => r.map((x, j) => i === j ? x * (1 + mu) : x))), next = tidy(v.map((x, i) => x + inv[i].reduce((t, q, j) => t + q * g[j], 0)));
      const o = run(next), e = cost(next, o, c); if (e < now) { gain = (now - e) / now; v = next; out = o; mu /= 4; } else mu *= 8;
    }
    if (gain < .002) break;
  }
  const s = style(v); return { curve: s.curve, axes: s.axes, was, left: err(out) };
}

// ---------- before/after pairs ----------
function shrink({ data, w, h }, W, H) {                                   // box average, RGBA -> flat RGB
  const sum = new Float64Array(W * H * 3), count = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * H / h | 0) * W + (x * W / w | 0), i = (y * w + x) * 4; count[o]++; for (let c = 0; c < 3; c++) sum[o * 3 + c] += data[i + c]; }
  return Float32Array.from(sum, (v, i) => v / count[i / 3 | 0]);
}
const luma = a => Float32Array.from({ length: a.length / 3 }, (_, i) => .3 * a[i * 3] + .59 * a[i * 3 + 1] + .11 * a[i * 3 + 2]);
function likeness(a, b) {                                                 // correlation of two brightness maps
  const ma = a.reduce((t, v) => t + v, 0) / a.length, mb = b.reduce((t, v) => t + v, 0) / b.length; let ab = 0, aa = 0, bb = 0;
  a.forEach((v, i) => { const p = v - ma, q = b[i] - mb; ab += p * q; aa += p * p; bb += q * q; }); return ab / Math.sqrt(aa * bb || 1);
}
export function matchPairs(pairs) {                                       // [{ before, after }], each { data: RGBA, w, h }
  const src = [], dst = [], each = Math.ceil(3600 / pairs.length);
  pairs.forEach(({ before: a, after: b }, i) => {
    if (Math.abs(a.w / a.h / (b.w / b.h) - 1) > .02) throw new Error(`Pair ${i + 1}: the two photos have different shapes. Use an uncropped edit.`);
    const k = Math.min(1, 160 / Math.max(a.w, a.h, b.w, b.h)), fit = q => Math.max(1, Math.round(q * k)), W = Math.min(fit(a.w), a.w, b.w), H = Math.min(fit(a.h), a.h, b.h);
    const p = shrink(a, W, H), q = shrink(b, W, H);
    if (likeness(luma(p), luma(q)) < .7) throw new Error(`Pair ${i + 1}: these don't look like the same photo. The edit must not be cropped, rotated or swapped.`);
    const n = W * H, take = Math.min(n, each);
    for (let j = 0; j < take; j++) { const o = Math.floor((j + .5) * n / take) * 3; src.push(p[o], p[o + 1], p[o + 2]); dst.push(q[o], q[o + 1], q[o + 2]); }
  });
  return fitStyle(Float32Array.from(src), Float32Array.from(dst));
}

// ---------- .cube LUTs ----------
export function readCube(t) {                                             // -> { title, size, flat (1D), lo, hi, v }
  const bad = m => { throw new Error(`This .cube file can't be used: ${m}`); }, L = { title: '', size: 0, flat: false, lo: [0, 0, 0], hi: [1, 1, 1], v: [] };
  const three = a => { const n = a.slice(0, 3).map(Number); return a.length >= 3 && n.every(Number.isFinite) ? n : bad('it has a line that is not three numbers'); };
  for (const raw of t.split(/\r\n?|\n/)) {
    const line = raw.replace(/^\uFEFF/, '').trim(); if (!line || line[0] === '#') continue;
    const [key, ...rest] = line.split(/\s+/);
    if (key === 'TITLE') L.title = line.slice(5).trim().replace(/^"|"$/g, '');
    else if (key === 'LUT_3D_SIZE' || key === 'LUT_1D_SIZE') { if (L.size) bad('it holds more than one table'); L.flat = key[4] === '1'; L.size = +rest[0]; if (!Number.isInteger(L.size) || L.size < 2 || L.size > (L.flat ? 65536 : 129)) bad('its size is not supported'); }
    else if (key === 'DOMAIN_MIN') L.lo = three(rest); else if (key === 'DOMAIN_MAX') L.hi = three(rest);
    else if (/^LUT_[13]D_INPUT_RANGE$/.test(key)) { const [a, b] = rest.map(Number); if (!Number.isFinite(a) || !Number.isFinite(b)) bad('its input range is not valid'); L.lo = [a, a, a]; L.hi = [b, b, b]; }
    else if (/^[-+.\d]/.test(key)) { for (const x of three([key, ...rest])) L.v.push(x); } // other keywords are ignored
  }
  if (!L.size) bad('it has no table size'); if (L.v.length !== 3 * (L.flat ? L.size : L.size ** 3)) bad('it has the wrong number of lines');
  if (L.lo.some((x, i) => x >= L.hi[i])) bad('its input range is not valid');
  return L;
}
export function sampleCube(L, rgb) {                                      // one colour, 0..1
  const m = L.size - 1, at = rgb.map((x, i) => clamp((x - L.lo[i]) / (L.hi[i] - L.lo[i]), 0, 1) * m), lo = at.map(x => Math.min(m - 1, Math.floor(x))), f = at.map((x, i) => x - lo[i]);
  if (L.flat) return lo.map((i, c) => L.v[i * 3 + c] * (1 - f[c]) + L.v[i * 3 + 3 + c] * f[c]);
  const out = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const d = [k & 1, k >> 1 & 1, k >> 2], w = d.reduce((t, b, i) => t * (b ? f[i] : 1 - f[i]), 1), o = ((lo[0] + d[0]) + L.size * (lo[1] + d[1]) + L.size ** 2 * (lo[2] + d[2])) * 3; // red changes fastest
    for (let c = 0; c < 3; c++) out[c] += w * L.v[o + c];
  }
  return out;
}
export function matchCube(L) {
  const src = [], dst = [];                                               // muted colours are sampled more densely: photos are mostly made of them
  for (const k of [.3, .65, 1]) for (let i = 0; i < 729; i++) {
    const c = [i % 9, (i / 9 | 0) % 9, i / 81 | 0].map(v => v / 8), y = (c[0] + c[1] + c[2]) / 3, p = c.map(v => y + (v - y) * k);
    src.push(...p.map(v => v * 255)); dst.push(...sampleCube(L, p).map(v => clamp(v, 0, 1) * 255));
  }
  return fitStyle(Float32Array.from(src), Float32Array.from(dst));
}

// ---------- warnings ----------
export const PROBLEMS = ['Crushed shadows', 'Blown highlights', 'Flattened colour', 'Banding risk'];
export function findProblems(src, out, s) {                               // RGBA before and after -> only what the style itself causes
  const slopes = curvePoints(s).map(sampleCurve).map(c => c.map((_, i) => { const a = Math.max(0, i - 4), b = Math.min(255, i + 4); return (c[b] - c[a]) * 255 / (b - a); }));
  const mask = new Uint8Array(src.length / 4), count = zeros(5);
  for (let i = 0, j = 0; i < src.length; i += 4, j++) {
    const r = src[i], g = src[i + 1], b = src[i + 2], R = out[i], Q = out[i + 1], B = out[i + 2], a = slopes[0][r], d = slopes[1][g], e = slopes[2][b];
    const top = Math.max(r, g, b), low = Math.min(r, g, b), TOP = Math.max(R, Q, B), LOW = Math.min(R, Q, B);
    count[mask[j] = TOP <= 3 && top > 10 ? 1 : TOP >= 254 && top < 248 ? 2 : (LOW <= 1 && low > 8) || (Math.max(a, d, e) < .25 && top > 10 && low < 245) ? 3 : Math.max(a, d, e) > 2.5 ? 4 : 0]++;
  }
  return { mask, share: count.slice(1).map(v => v / mask.length) };
}
