import { X, BASES, AXES, LIMITS, neutral, tealAmber, curvePoints, sampleCurve, buildGrid, applyGrid, buildPf3, readPf3, nameError, matchLook, cleanStyle, writeProject, readProject, matchPairs, readCube, matchCube, findProblems, PROBLEMS } from './core.js';
const $ = id => document.getElementById(id), KEY = 'pf3-studio', MAX = 1400;
const LABEL = { amount: 'Strength', exposure: 'Brightness', highlights: 'Highlights', shadows: 'Shadows', blacks: 'Black level', whites: 'White level', temp: 'Temperature', tint: 'Tint',
  shadowTemp: 'Shadow warmth', highTemp: 'Highlight warmth', hue: 'Hue', sat: 'Saturation', light: 'Lightness', contrast: 'Contrast', saturation: 'Saturation', tone: 'Colour tone', strength: 'Sharpness', fineness: 'Fineness', threshold: 'Threshold' };
const COOL_WARM = 'linear-gradient(90deg,#4f8fd6,#777 50%,#e09a3e)', TRACK = { temp: COOL_WARM, shadowTemp: COOL_WARM, highTemp: COOL_WARM, tint: 'linear-gradient(90deg,#4da55a,#777 50%,#c45bb4)' };

let s = load(), axis = 4, chan = 0, shown = null;
const photos = { look: [], mine: [], before: [], after: [] };
const isTarget = p => photos.look.includes(p) || photos.after.includes(p); // shown as it is, without the style

// ---------- state ----------
function load() { try { return cleanStyle({ ...neutral(), ...JSON.parse(localStorage.getItem(KEY)) }); } catch { return neutral(); } }
let saved = JSON.stringify(s); const past = [], future = [];
const remember = () => { try { localStorage.setItem(KEY, saved); } catch { /* private window: settings just aren't remembered */ } };
function commit() {                                                       // one undo step per finished change
  const now = JSON.stringify(s); if (now === saved) return;
  past.push(saved); future.length = 0; saved = now; remember(); $('undo').disabled = false; $('redo').disabled = true;
}
function replace(next) { s = next; commit(); draw(); }
function step(from, to) { commit(); if (!from.length) return; to.push(saved); s = JSON.parse(saved = from.pop()); remember(); draw(); }
const undo = () => step(past, future), redo = () => step(future, past);
const say = (t, bad) => { $('msg').textContent = t; $('msg').classList.toggle('bad', !!bad); };

// ---------- sliders ----------
const place = k => k === 'amount' ? [s, k] : k in s.grade ? [s.grade, k] : k in s.basic ? [s.basic, k] : [s.axes[axis], ['hue', 'sat', 'light'].indexOf(k)];
const rows = [];
for (const box of document.querySelectorAll('[data-rows]')) for (const k of box.dataset.rows.split(' ')) {
  const row = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output'), [min, max] = LIMITS[k];
  row.className = 'row'; input.className = 's'; Object.assign(input, { type: 'range', min, max, step: 1 }); row.title = 'Double-click to reset';
  if (TRACK[k]) input.style.setProperty('--track', TRACK[k]);
  const set = v => { const [o, key] = place(k); o[key] = v; draw(); };
  input.oninput = () => set(+input.value); input.onchange = commit;
  row.ondblclick = () => { const n = neutral(); set(k === 'amount' ? 100 : n.grade[k] ?? n.basic[k] ?? 0); commit(); };
  row.append(LABEL[k], input, out); box.style.display = 'grid'; box.style.gap = '9px'; box.append(row);
  rows.push(() => { const [o, key] = place(k), v = o[key]; input.value = v; out.textContent = min < 0 && v > 0 ? '+' + v : v;
    if (k === 'hue') input.style.setProperty('--track', `linear-gradient(90deg,${[-60, 0, 60].map(d => `hsl(${axis * 60 + d} 65% 50%)`)})`); });
}

// ---------- colour and channel tabs ----------
const tabs = (box, names, pick) => names.map((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.onclick = () => { pick(i); draw(); }; box.append(b); return b; });
const hueTabs = tabs($('hues'), AXES, i => axis = i); hueTabs.forEach((b, i) => { b.style.setProperty('--c', `hsl(${i * 60} 62% 52%)`); b.ariaLabel = b.title = AXES[i]; });
const chanTabs = tabs($('chans'), ['All', 'Red', 'Green', 'Blue'], i => chan = i); chanTabs.forEach((b, i) => b.textContent = ['All', 'Red', 'Green', 'Blue'][i]);

// ---------- curve editor ----------
const NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); $('curve').append(e); return e; };
[64, 128, 191].forEach(v => { el('path', { d: `M${v} 0V255M0 ${v}H255`, stroke: '#333' }); }); el('path', { d: 'M0 255L255 0', stroke: '#555' });
const COLORS = ['#ff7b6b', '#6fd07a', '#7ba7ff'], lines = COLORS.map(stroke => el('path', { stroke }));
const heights = () => curvePoints(s)[chan ? chan - 1 : 1];
function movePoint(i, y) {
  const now = heights(), lo = i ? now[i - 1] : 0, hi = i < 9 ? now[i + 1] : 255; if (!s.amount) return say('Raise Strength above 0 to edit the curve.', true);
  s.curve[chan][i] += (Math.max(lo, Math.min(hi, y)) - now[i]) / (s.amount / 100); draw();
}
const dots = X.map((x, i) => {
  const c = el('circle', { cx: x, r: 6, tabindex: 0, role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 255, 'aria-label': `Curve point at ${x}` });
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); c.onpointermove = m => { const r = $('curve').getBoundingClientRect(); movePoint(i, Math.round(255 * (1 - (m.clientY - r.top) / r.height))); }; };
  c.onpointerup = c.onpointercancel = () => { c.onpointermove = null; commit(); };
  c.onkeydown = e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); movePoint(i, heights()[i] + d * (e.shiftKey ? 10 : 1)); commit(); } };
  c.ondblclick = () => { s.curve[chan][i] = 0; draw(); commit(); }; return c;
});

// ---------- drawing ----------
const canvas = $('canvas'), ctx = canvas.getContext('2d'), layer = document.createElement('canvas'), chart = makeChart();
let queued = 0;
function draw() { queued ||= requestAnimationFrame(() => { queued = 0; paint(); }); }
function paint() {
  rows.forEach(f => f());
  if (document.activeElement !== $('name')) $('name').value = s.name;
  $('base').value = s.base; $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('match').disabled = !photos.look.length; $('matchPairs').disabled = !photos.before.length || photos.before.length !== photos.after.length;
  hueTabs.forEach((b, i) => { b.ariaPressed = i === axis; b.classList.toggle('used', s.axes[i].some(Boolean)); }); chanTabs.forEach((b, i) => b.ariaPressed = i === chan);
  curvePoints(s).forEach((p, c) => lines[c].setAttribute('d', 'M' + [...sampleCurve(p)].map((v, i) => `${i} ${(255 - v * 255).toFixed(1)}`).join('L')));
  heights().forEach((y, i) => { dots[i].setAttribute('cy', 255 - y); dots[i].setAttribute('aria-valuenow', y); dots[i].setAttribute('fill', chan ? COLORS[chan - 1] : '#f2f2f2'); });
  const p = shown ?? chart, isLook = isTarget(p), other = comparing();
  if (canvas.width !== p.w || canvas.height !== p.h) { canvas.width = p.w; canvas.height = p.h; }
  $('view').style.setProperty('--ar', p.w / p.h); $('view').classList.toggle('single', isLook); $('tagA').textContent = isLook ? photos.look.includes(p) ? 'Look to match' : 'Edited photo' : other?.name ?? 'Before'; $('tagB').textContent = other ? s.name : 'After';
  $('legend').replaceChildren();
  if (isLook) return ctx.putImageData(p.data, 0, 0);
  p.out ??= new ImageData(p.w, p.h); applyGrid(p.data.data, buildGrid(s), p.out.data);
  const key = JSON.stringify(other); if (!other) p.left = p.leftKey = null;
  else if (p.leftKey !== key) { p.left ??= new ImageData(p.w, p.h); applyGrid(p.data.data, buildGrid(other), p.left.data); p.leftKey = key; }
  if ($('warn').checked) showWarnings(p);
  divide();
}
function divide() {
  const p = shown ?? chart, x = Math.round(p.w * $('split').value / 100); $('view').style.setProperty('--split', $('split').value + '%');
  if (p.out) { ctx.putImageData(p.out, 0, 0); if (x) ctx.putImageData(p.left ?? p.data, 0, 0, 0, 0, x, p.h); }
}
const MARK = [[60, 120, 255], [255, 50, 50], [255, 220, 0], [255, 60, 220]], percent = v => v < .01 ? '<1%' : Math.round(v * 100) + '%';
function showWarnings(p) {                                                // painted over the After side
  const { mask, share } = findProblems(p.data.data, p.out.data, s), d = p.out.data;
  mask.forEach((m, j) => { if (m) d.set(MARK[m - 1], j * 4); });
  $('legend').replaceChildren(...PROBLEMS.flatMap((n, i) => { if (!share[i]) return []; const e = document.createElement('span'), c = document.createElement('i'); c.style.background = `rgb(${MARK[i]})`; e.append(c, `${n} ${percent(share[i])}`); return [e]; }));
  if (!share.some(Boolean)) $('legend').textContent = 'No problems found in this photo.';
}
function makeChart() {                                                    // shown until a photo is added
  layer.width = 1200; layer.height = 800; const c = layer.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < 24; i++) for (let j = 0; j < 8; j++) { c.fillStyle = `hsl(${i * 15} ${j < 4 ? 75 : 35}% ${[72, 56, 40, 24][j % 4]}%)`; c.fillRect(i * 50, j * 65, 50, 65); }
  ['#f1cdb5', '#e0ac8c', '#c68863', '#9a6547', '#6b432f', '#4a2f24', '#9db7d8', '#5f82ad', '#3a5878', '#7f9a55', '#56703a', '#374b2c'].forEach((v, i) => { c.fillStyle = v; c.fillRect(i * 100, 520, 100, 150); });
  for (let x = 0; x < 1200; x++) { const v = Math.round(x / 1199 * 255); c.fillStyle = `rgb(${v} ${v} ${v})`; c.fillRect(x, 670, 1, 130); }
  return { w: 1200, h: 800, data: c.getImageData(0, 0, 1200, 800) };
}

// ---------- photos ----------
async function pixels(file, max) {
  const b = await createImageBitmap(file), k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
}
async function add(kind, files) {
  if (kind === 'before' || kind === 'after') files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); // pairs are made in name order
  const failed = []; let last;
  for (const f of files) try {
    const c = await pixels(f, MAX), p = last = { name: f.name, w: c.width, h: c.height, data: c.getContext('2d').getImageData(0, 0, c.width, c.height) };
    if (kind === 'look') { const t = await pixels(f, 256), d = t.getContext('2d').getImageData(0, 0, t.width, t.height).data; p.rgb = d.filter((_, i) => i % 4 < 3); }
    p.thumb = document.createElement('canvas'); p.thumb.height = 120; p.thumb.width = Math.max(1, Math.round(120 * c.width / c.height)); p.thumb.getContext('2d').drawImage(c, 0, 0, p.thumb.width, 120);
    photos[kind].push(p);
  } catch { failed.push(f.name); }
  if (last && (kind === 'mine' || !photos.mine.length)) shown = last;
  thumbs(); draw();
  if (failed.length) say(`Couldn't open ${failed.join(', ')}. Browsers can't read RAW (CR3) or most HEIC files, so export a JPEG first.`, true);
  else if (last) say(kind === 'look' ? 'Added. Press “Match the look photos” to set the sliders from them.' : kind === 'mine' ? '' : photos.before.length === photos.after.length ? 'Check that each pair shows the same shot, then press “Match the pairs”.' : `Now add the ${photos.before.length > photos.after.length ? 'edited versions' : 'originals'}, in the same order.`);
}
function thumb(p, remove) {
  const d = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button'); d.className = 'thumb'; b.type = x.type = 'button';
  b.append(p.thumb); b.ariaLabel = `Show ${p.name}`; b.title = p.name; b.ariaPressed = p === shown; b.onclick = () => { shown = p; thumbs(); draw(); };
  x.className = 'x'; x.textContent = '×'; x.ariaLabel = `Remove ${p.name}`; x.onclick = () => { remove(); if (!Object.values(photos).some(l => l.includes(shown))) shown = photos.mine[0] ?? photos.look[0] ?? photos.before[0] ?? null; thumbs(); draw(); };
  d.append(b, x); return d;
}
function thumbs() {
  for (const kind of ['look', 'mine']) $(kind).querySelector('.thumbs').replaceChildren(...photos[kind].map((p, i) => thumb(p, () => photos[kind].splice(i, 1))));
  $('pairs').querySelector('.thumbs').replaceChildren(...Array.from({ length: Math.max(photos.before.length, photos.after.length) }, (_, i) => {
    const d = document.createElement('div'); d.className = 'pair';
    d.append(...['before', 'after'].map(kind => { if (photos[kind][i]) return thumb(photos[kind][i], () => photos[kind].splice(i, 1)); const e = document.createElement('span'); e.className = 'missing'; e.textContent = `Add ${kind}`; return e; })); return d;
  }));
}
for (const kind of ['look', 'mine']) {
  const box = $(kind), input = box.querySelector('input'); input.onchange = () => { add(kind, [...input.files]); input.value = ''; };
  box.ondragover = () => box.classList.add('over'); box.ondragleave = () => box.classList.remove('over'); box.ondrop = e => { box.classList.remove('over'); add(kind, [...e.dataTransfer.files]); };
}
for (const input of $('pairs').querySelectorAll('input')) input.onchange = () => { add(input.dataset.kind, [...input.files]); input.value = ''; };
$('pairs').ondrop = () => say('Use the Before and After buttons for pairs, so the app knows which is which.', true);
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault()); // a missed drop must not leave the page

// ---------- buttons ----------
$('base').append(...Object.keys(BASES).map(n => new Option(n)));
$('base').onchange = e => { s.base = e.target.value; commit(); say('Base style changed. The preview can\'t show this, so check it on photos shot in that style.'); };
$('name').oninput = e => { const bad = nameError(e.target.value); $('save').disabled = !!bad; say(bad, !!bad); if (!bad) s.name = e.target.value; };
$('name').onblur = () => { $('save').disabled = false; if (nameError($('name').value)) say(''); commit(); draw(); };
$('split').oninput = divide; $('undo').onclick = undo; $('redo').onclick = redo; $('against').onchange = $('warn').onchange = draw;
$('reset').onclick = () => replace({ ...neutral(), name: s.name, base: s.base });
addEventListener('keydown', e => { const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y') && e.target !== $('name')) { e.preventDefault(); (k === 'y' || e.shiftKey ? redo : undo)(); } });
const showResult = () => { if (isTarget(shown)) { shown = photos.mine[0] ?? photos.before[0] ?? null; thumbs(); } };
function useFit(m, extra) {                                               // a fit describes the whole look, so it replaces every setting except sharpness
  replace({ ...s, ...extra, amount: 100, grade: neutral().grade, curve: m.curve, axes: m.axes, basic: { ...s.basic, contrast: 0, saturation: 0, tone: 0 } });
  return m.was < 1.5 ? 'There is almost no difference to copy.' : `The style covers about ${Math.max(0, Math.round(100 * (1 - m.left / m.was)))}% of the change.`;
}
const working = async t => { say(t); await new Promise(r => setTimeout(r, 30)); }; // lets the message appear before the page is busy
$('matchPairs').onclick = async () => {
  const pairs = photos.before.map((p, i) => [p, photos.after[i]].map(q => ({ data: q.data.data, w: q.w, h: q.h }))).map(([before, after]) => ({ before, after }));
  await working('Matching…');
  try { const m = matchPairs(pairs); showResult(); say(`Matched ${pairs.length} pair${pairs.length > 1 ? 's' : ''}. ${useFit(m)} Local edits, grain and sharpening can't be copied.`); } catch (err) { say(err.message, true); }
};
$('match').onclick = () => {
  const n = photos.look.length, m = matchLook(photos.look.map(p => p.rgb)); showResult();
  replace({ ...s, ...m, amount: 100, curve: neutral().curve });
  say(`Matched ${n} photo${n > 1 ? 's' : ''}. ${n < 5 ? 'With this few it stays careful: add more photos, or raise Strength. ' : ''}Fine-tune with the sliders.`);
};
$('open').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (/\.cube$/i.test(f.name)) {
      const L = readCube(await f.text()); await working('Converting the LUT…');
      const name = (L.title || f.name.replace(/\.cube$/i, '')).replace(/[^\x20-\x7e]/g, '').trim().slice(0, 31).trim() || 'LUT'; say(`Opened ${f.name}. ${useFit(matchCube(L), { name })} LUTs made for log footage won't look right.`);
    } else if (/\.pf3$/i.test(f.name)) { replace(readPf3(new Uint8Array(await f.arrayBuffer()))); say(`Opened ${f.name}. Its light and temperature changes are in the tone curve.`); }
    else { replace(readProject(await f.text())); say(`Opened ${f.name}.`); }
  } catch (err) { say(err.message, true); }
};
function download(data, ext, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = s.name.trim().replace(/[^\w-]+/g, '_') + ext; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return a.download;
}
$('project').onclick = () => say(`Saved ${download(writeProject(s), '.pf3project', 'application/json')}. Open it here to keep editing.`);
$('save').onclick = () => {
  try {
    const bytes = buildPf3(s); readPf3(bytes);                            // re-reads the finished file, so a damaged one is never saved
    const p = shown && !isTarget(shown) ? shown : null, bad = p ? findProblems(p.data.data, applyGrid(p.data.data, buildGrid(s)), s).share : [];
    const notes = PROBLEMS.flatMap((n, i) => bad[i] >= .01 ? [`${n.toLowerCase()} ${percent(bad[i])}`] : []);
    say(`Saved ${download(bytes, '.pf3', 'application/octet-stream')} and checked the file. ${notes.length ? `On the photo shown: ${notes.join(', ')}. Turn on Show warnings to see where.` : 'Load it with Canon EOS Utility on Windows or macOS.'}`);
  } catch (err) { say(err.message, true); }
};

// ---------- my styles ----------
const SHELF = KEY + '-styles', built = tealAmber();
function shelf() {                                                        // read each time, so two open tabs don't overwrite each other
  let list; try { list = JSON.parse(localStorage.getItem(SHELF)); } catch { /* treated as empty */ }
  return Array.isArray(list) ? list.flatMap(v => { try { return [cleanStyle(v)]; } catch { return []; } }) : [];
}
function setShelf(list) { try { localStorage.setItem(SHELF, JSON.stringify(list)); } catch { say("This browser won't store styles. Use Save project instead.", true); return false; } listStyles(); return true; }
function comparing() { const v = $('against').value; return v === 'built' ? built : v ? styles.find(t => t.name === v.slice(2)) : undefined; }
let styles = [];
function listStyles() {
  styles = shelf(); const now = $('against').value, button = (t, label, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.ariaLabel = b.title = label; b.onclick = f; return b; };
  $('styles').replaceChildren(...[built, ...styles].map(t => {
    const li = document.createElement('li'); li.append(button(t.name, `Load ${t.name}`, () => { replace(structuredClone(t)); say(`Loaded ${t.name}. Undo brings back what you had.`); }));
    if (t !== built) li.append(button('×', `Delete ${t.name}`, () => { if (confirm(`Delete “${t.name}” from My styles? This can't be undone.`) && setShelf(shelf().filter(u => u.name !== t.name))) say(`Deleted ${t.name}.`); }));
    return li;
  }));
  $('against').replaceChildren(new Option('Before', ''), new Option(built.name, 'built'), ...styles.map(t => new Option(t.name, 'u:' + t.name)));
  $('against').value = now; if ($('against').selectedIndex < 0) $('against').value = '';
  draw();
}
$('keep').onclick = () => {
  const list = shelf(), i = list.findIndex(t => t.name === s.name); if (i >= 0 && JSON.stringify(list[i]) !== JSON.stringify(s) && !confirm(`Replace the saved “${s.name}”? To keep both, cancel and change the name first.`)) return;
  list.splice(i < 0 ? list.length : i, 1, s); if (setShelf(list)) say(`Saved ${s.name} in My styles.`);
};
addEventListener('storage', e => { if (e.key === SHELF) listStyles(); });
listStyles();

// ---------- welcome, and the desktop app ----------
document.documentElement.classList.toggle('desktop', navigator.userAgent.includes('Electron'));
$('help').onclick = () => { if (!$('welcome').open) $('welcome').showModal(); };
$('welcome').onclose = () => { try { localStorage.setItem(KEY + '-welcomed', '1'); } catch { /* shown again next time */ } };
let welcomed; try { welcomed = localStorage.getItem(KEY + '-welcomed'); } catch { /* private window */ }
if (!welcomed) $('help').onclick();
