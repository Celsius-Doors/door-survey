'use strict';
{
// ======================================================================
// Tap-to-choose lists. Edit these to change the options shown in the app.
// Every list also has an "Other" box for anything not listed.
// ======================================================================
const OPTIONS = {
  resp: ['Next day', '2 / 3 days', '3 days +'],
  access: ['Steps', 'Ladders', 'Podium', 'Scaffold tower', 'Scissor lift', 'MEWP / cherry picker', 'None'],
  yesNoNA: ['Yes', 'No', 'N/A'],
  hours: ['M-F 8-5', 'Evenings', 'Weekends', 'Out of hours'],
  colour: ['Black RAL 9005', 'Traffic white RAL 9016', 'Pure white RAL 9010', 'Anthracite grey RAL 7016',
    'Light grey RAL 7035', 'Silver RAL 9006', 'Brown RAL 8014', 'Green RAL 6005', 'Blue RAL 5010', 'Galvanised / mill finish'],
  canopy: ['Canopy', 'Fascia', 'Motor cover', 'None'],
  fixing: ['Brick', 'Block', 'Concrete', 'Steel', 'Timber', 'Cladding', 'Stone'],
  drive: ['Tube motor', 'Direct drive', 'N/A'],
  handing: ['Left', 'Right', 'N/A'],
  phase: ['1ph', '3ph', 'N/A'],
  power: ['CDL', 'Client', 'N/A'],
  operation: ['Manual', 'Electric', 'Electric + remote', 'Electric + key switch'],
  fire: ['N/A', '1 hour', '2 hours', '4 hours'],
  vision: ['N/A', 'Vision panels', 'Frames'],
};

// Form layout: [section title, [[key, label, type, options?, wide?], ...]]
const SECTIONS = [
  ['Job details', [
    ['client', 'Client', 'text'],
    ['contact', 'Contact', 'text'],
    ['reference', 'Reference', 'text'],
    ['site', 'Site address', 'text', null, true],
    ['completedBy', 'Survey completed by', 'text'],
    ['date', 'Date', 'date'],
    ['resp', "Response required", 'choice', 'resp'],
  ]],
  ['Notes', [
    ['notes.0', 'Note 1', 'text', null, true],
    ['notes.1', 'Note 2', 'text', null, true],
    ['notes.2', 'Note 3', 'text', null, true],
  ]],
  ['Labour and access', [
    ['engineers', 'No. of engineers', 'number'],
    ['siteHours', 'Est. site hours', 'number'],
    ['travelHours', 'Est. total travel hours', 'number'],
    ['maxHeight', 'Max working height', 'text'],
    ['access', "Access equipment required", 'choice', 'access', true],
    ['hours', 'Hours of work', 'choice', 'hours', true],
    ['delCharges', 'Delivery charges apply', 'choice', 'yesNoNA'],
    ['induction', 'Induction needed', 'choice', 'yesNoNA'],
    ['addSurvey', "Additional survey visit required", 'choice', 'yesNoNA'],
  ]],
  ['Parts', 'parts'],
  ['Measurements', 'diagram'],
  ['Specification', [
    ['colour', '1. Finished colour of door', 'choice', 'colour', true],
    ['canopy', '2. Canopy / fascia / motor cover', 'choice', 'canopy', true],
    ['fixing', '3. Fixing material', 'choice', 'fixing', true],
    ['drive', '4. Tube or direct drive motor', 'choice', 'drive'],
    ['handMotor', "5. Required handing of motor", 'choice', 'handing'],
    ['handControls', "6. Required handing of controls", 'choice', 'handing'],
    ['phase', '7. 1ph or 3ph configuration', 'choice', 'phase'],
    ['power', '8. CDL or client for power', 'choice', 'power'],
    ['operation', 'Detail of operation', 'choice', 'operation', true],
    ['fire', 'Fire rating', 'choice', 'fire'],
    ['vision', 'Vision panels / frames', 'choice', 'vision'],
    ['steelwork', 'Additional steelwork', 'textarea', null, true],
    ['doorParts', 'Additional door parts', 'textarea', null, true],
    ['finalNotes', 'Notes', 'textarea', null, true],
  ]],
  ['Site photos', 'photos'],
];
const MEAS = [['sow', 'SOW'], ['soh', 'SOH'], ['maxA', 'Max A'], ['maxB', 'Max B'], ['maxC', 'Max C']];
const MAX_PARTS = 13;

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; }

// ---------- storage (IndexedDB, with in-memory fallback) ----------
const mem = new Map();
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('door-survey', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('surveys', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch(e => { console.warn('IndexedDB unavailable', e); return null; });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  if (!d) return fn(null);
  return new Promise((res, rej) => {
    const t = d.transaction('surveys', mode), s = t.objectStore('surveys');
    const r = fn(s);
    t.oncomplete = () => res(r?.result);
    t.onerror = () => rej(t.error);
  });
}
const store = {
  all: async () => (await db()) ? tx('readonly', s => s.getAll()) : [...mem.values()],
  get: async id => (await db()) ? tx('readonly', s => s.get(id)) : mem.get(id),
  put: async v => (await db()) ? tx('readwrite', s => s.put(v)) : mem.set(v.id, v),
  del: async id => (await db()) ? tx('readwrite', s => s.delete(id)) : mem.delete(id),
};
try { navigator.storage?.persist?.(); } catch (e) { /* ignore */ }

// ---------- dialog ----------
function ask(title, text, buttons) {
  return new Promise(res => {
    const d = $('dlg');
    $('dlgTitle').textContent = title;
    $('dlgText').textContent = text;
    $('dlgBtns').replaceChildren(...buttons.map(([label, val, cls]) =>
      el('button', { type: 'button', class: cls || 'plain', textContent: label, onclick: () => { d.close(); res(val); } })));
    d.onclose = () => res(null);
    d.showModal();
  });
}

// ---------- list view ----------
let current = null, saveTimer = null;

async function showList() {
  current = null;
  $('formView').hidden = true; $('listView').hidden = false;
  $('back').hidden = true; $('exportBtn').hidden = true; $('saved').textContent = '';
  location.hash = '';
  const all = (await store.all()).sort((a, b) => b.updated - a.updated);
  const q = $('search').value.trim().toLowerCase();
  const shown = all.filter(s => !q || [s.client, s.site, s.reference, s.contact].join(' ').toLowerCase().includes(q));
  const list = $('list');
  if (!shown.length) {
    list.replaceChildren(el('p', { class: 'empty', textContent: all.length ? 'No surveys match your search.' : 'No surveys yet. Tap New survey to start one.' }));
    return;
  }
  list.replaceChildren(...shown.map(s => el('div', { class: 'item' },
    el('button', { class: 'open', onclick: () => openSurvey(s.id) },
      el('b', { textContent: s.client || 'Untitled survey' }),
      el('small', { textContent: [s.reference, s.site, fmtDate(s.date), s.photos?.length ? `${s.photos.length} photo${s.photos.length > 1 ? 's' : ''}` : ''].filter(Boolean).join('  ·  ') })),
    el('div', { class: 'acts' },
      el('button', { textContent: 'Copy', title: 'Start a new survey from this one', onclick: () => duplicate(s) }),
      el('button', { textContent: 'Delete', onclick: () => remove(s) })))));
}

function blank() {
  let last = '';
  try { last = localStorage.getItem('completedBy') || ''; } catch (e) { /* ignore */ }
  return { id: uid(), created: Date.now(), updated: Date.now(), date: today(), completedBy: last,
    notes: ['', '', ''], parts: [{ qty: '', desc: '', notes: '' }], photos: [] };
}

async function newSurvey() { const s = blank(); await store.put(s); openSurvey(s.id); }

async function duplicate(s) {
  const c = structuredClone(s);
  Object.assign(c, { id: uid(), created: Date.now(), updated: Date.now(), date: today(), photos: [] });
  await store.put(c);
  openSurvey(c.id);
}

async function remove(s) {
  const ok = await ask('Delete this survey?', `${s.client || 'Untitled survey'} and its photos will be removed from this device.`,
    [['Cancel', false], ['Delete', true, 'danger']]);
  if (ok) { await store.del(s.id); showList(); }
}

// ---------- form view ----------
async function openSurvey(id) {
  const s = await store.get(id);
  if (!s) return showList();
  current = s;
  location.hash = 's-' + id;
  $('listView').hidden = true; $('formView').hidden = false;
  $('back').hidden = false; $('exportBtn').hidden = false; $('saved').textContent = '';
  renderForm();
  scrollTo(0, 0);
}

function changed() {
  current.updated = Date.now();
  $('saved').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}
async function save() {
  clearTimeout(saveTimer);
  if (!current) return;
  try {
    await store.put(current);
    $('saved').textContent = 'Saved';
    if (current.completedBy) try { localStorage.setItem('completedBy', current.completedBy); } catch (e) { /* ignore */ }
  } catch (e) {
    $('saved').textContent = 'Not saved';
    console.error(e);
  }
}

function field([key, label, type, opts, wide]) {
  const val = getPath(current, key) ?? '';
  const id = 'f-' + key.replace('.', '-');
  let input;
  if (type === 'choice') input = choice(key, OPTIONS[opts], val, label);
  else if (type === 'textarea') input = el('textarea', { id, value: val, oninput: e => { setPath(current, key, e.target.value); changed(); } });
  else input = el('input', { id, type: type === 'number' ? 'text' : type, value: val,
    inputMode: type === 'number' ? 'decimal' : 'text',
    oninput: e => { setPath(current, key, e.target.value); changed(); } });
  if (type === 'choice') return el('div', { class: 'f' + (wide ? ' wide' : ''), role: 'group', 'aria-label': label }, el('span', { textContent: label }), input);
  return el('label', { class: 'f' + (wide ? ' wide' : '') }, el('span', { textContent: label }), input);
}

function choice(key, opts, val, label) {
  const wrap = el('div', { class: 'chips' });
  const other = el('input', { type: 'text', placeholder: 'Other…', 'aria-label': `${label}: other`,
    value: opts.includes(val) ? '' : val });
  const paint = () => {
    const v = getPath(current, key) ?? '';
    for (const b of wrap.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
    other.classList.toggle('on', !!v && !opts.includes(v));
  };
  for (const o of opts) wrap.append(el('button', { type: 'button', textContent: o, 'data-v': o,
    onclick: () => { const now = getPath(current, key) === o ? '' : o; setPath(current, key, now); other.value = ''; paint(); changed(); } }));
  other.addEventListener('input', () => { setPath(current, key, other.value); paint(); changed(); });
  wrap.append(other);
  paint();
  return wrap;
}

function partsSection() {
  const box = el('div', { class: 'parts' });
  const draw = () => {
    current.parts ||= [];
    box.replaceChildren(
      el('div', { class: 'prow phead' }, el('span', { textContent: 'Qty' }), el('span', { textContent: 'Description / part number' }), el('span', { class: 'pn', textContent: 'Notes' })),
      ...current.parts.map((p, i) => el('div', { class: 'prow' },
        el('input', { value: p.qty, placeholder: '1 No.', 'aria-label': `Part ${i + 1} quantity`, oninput: e => { p.qty = e.target.value; changed(); } }),
        el('input', { value: p.desc, 'aria-label': `Part ${i + 1} description`, oninput: e => { p.desc = e.target.value; changed(); } }),
        el('input', { class: 'pn', value: p.notes, 'aria-label': `Part ${i + 1} notes`, oninput: e => { p.notes = e.target.value; changed(); } }),
        el('button', { type: 'button', textContent: '×', 'aria-label': `Remove part ${i + 1}`,
          onclick: () => { current.parts.splice(i, 1); changed(); draw(); } }))),
      current.parts.length < MAX_PARTS
        ? el('div', {}, el('button', { type: 'button', class: 'plain', textContent: 'Add part',
            onclick: () => { current.parts.push({ qty: '', desc: '', notes: '' }); changed(); draw(); box.querySelectorAll('.prow input')[current.parts.length * 3 - 3]?.focus(); } }))
        : el('small', { textContent: `The form has room for ${MAX_PARTS} parts.` }));
  };
  draw();
  return box;
}

function diagramSection() {
  const svg = `<svg viewBox="0 0 270 125" role="img" aria-label="Door opening with A, B, C, SOW and SOH measurements" fill="none" stroke="currentColor">
    <g stroke-width="3"><path d="M57 116V22H213V116"/></g><path d="M10 116H260" stroke-width="1.5"/>
    <g stroke-dasharray="3 3" stroke-width="1"><path d="M37 22V116M233 22V116M10 2H233M57 2V22M37 60H57M213 60H233M57 108H213M165 22V116"/></g>
    <g fill="var(--card)" stroke-width="1"><rect x="66" y="0" width="14" height="11"/><rect x="9" y="55" width="14" height="11"/><rect x="238" y="55" width="14" height="11"/><rect x="116" y="102" width="26" height="11"/><rect x="158" y="48" width="14" height="30"/></g>
    <g fill="currentColor" stroke="none" font-size="8" text-anchor="middle" font-family="inherit"><text x="73" y="8.5">B</text><text x="16" y="63.5">A</text><text x="245" y="63.5">C</text><text x="129" y="110.5">SOW</text><text x="165" y="58">S</text><text x="165" y="66">O</text><text x="165" y="74">H</text></g></svg>`;
  const pic = el('div'); pic.innerHTML = svg; // fixed markup, no user data
  const meas = el('div', { class: 'meas' }, MEAS.map(([k, l]) => el('label', {},
    el('span', { textContent: l }),
    el('input', { id: 'f-' + k, type: 'text', inputMode: 'numeric', value: current[k] ?? '', oninput: e => { current[k] = e.target.value; changed(); } }),
    el('em', { textContent: 'mm' }))));
  return el('div', { class: 'diagram' }, pic, meas);
}

// Resizes a photo to at most 1600px and re-encodes it as JPEG, so it fits in the PDF.
async function toJpeg(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let src = bmp, w, h;
  if (bmp) { w = bmp.width; h = bmp.height; }
  else {
    const img = new Image(); img.src = URL.createObjectURL(file);
    await img.decode(); src = img; w = img.naturalWidth; h = img.naturalHeight;
  }
  const k = Math.min(1, 1600 / Math.max(w, h));
  const c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
}

function photosSection() {
  const box = el('div');
  const urls = [];
  const draw = () => {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    current.photos ||= [];
    const fileIn = el('input', { type: 'file', accept: 'image/*', multiple: true, onchange: async e => {
      const files = [...e.target.files];
      e.target.value = '';
      $('saved').textContent = 'Adding photos…';
      for (const f of files) {
        try { current.photos.push({ id: uid(), blob: await toJpeg(f), caption: '' }); }
        catch (err) { console.error(err); }
      }
      changed(); draw();
    } });
    box.replaceChildren(
      el('label', { class: 'primary addphoto' }, 'Take or add photos', fileIn),
      el('div', { class: 'photos' }, current.photos.map((p, i) => {
        const u = URL.createObjectURL(p.blob); urls.push(u);
        const move = d => { const j = i + d; if (j < 0 || j >= current.photos.length) return;
          [current.photos[i], current.photos[j]] = [current.photos[j], current.photos[i]]; changed(); draw(); };
        return el('div', { class: 'photo' },
          el('img', { src: u, alt: p.caption || `Photo ${i + 1}` }),
          el('input', { value: p.caption, placeholder: `Photo ${i + 1} caption`, 'aria-label': `Photo ${i + 1} caption`,
            oninput: e => { p.caption = e.target.value; changed(); } }),
          el('div', { class: 'row' },
            el('button', { type: 'button', textContent: '←', 'aria-label': 'Move earlier', onclick: () => move(-1) }),
            el('button', { type: 'button', textContent: '→', 'aria-label': 'Move later', onclick: () => move(1) }),
            el('button', { type: 'button', textContent: 'Remove', style: 'margin-left:auto', onclick: async () => {
              if (await ask('Remove this photo?', '', [['Cancel', false], ['Remove', true, 'danger']])) {
                current.photos.splice(i, 1); changed(); draw(); } } })));
      })));
  };
  draw();
  return box;
}

function renderForm() {
  const form = $('form');
  form.replaceChildren(...SECTIONS.map(([title, body]) => el('fieldset', {},
    el('legend', { textContent: title }),
    body === 'parts' ? partsSection()
      : body === 'diagram' ? diagramSection()
      : body === 'photos' ? photosSection()
      : el('div', { class: 'grid' }, body.map(field)))));
}

// ---------- export ----------
function fileName(s) {
  const bits = ['Survey', s.client, s.reference, s.date].filter(Boolean).join(' - ');
  return bits.replace(/[\\/:*?"<>|]+/g, '').slice(0, 120) + '.pdf';
}

async function exportPdf() {
  await save();
  const btn = $('exportBtn');
  btn.disabled = true; btn.textContent = 'Making PDF…';
  let blob;
  try { blob = await buildSurveyPdf(current); }
  catch (e) { console.error(e); await ask('PDF could not be made', String(e.message || e), [['OK', null]]); return; }
  finally { btn.disabled = false; btn.textContent = 'Export PDF'; }

  const file = new File([blob], fileName(current), { type: 'application/pdf' });
  const canShare = !!navigator.canShare?.({ files: [file] });
  const buttons = [['Preview', 'view'], ['Save', 'save']];
  if (canShare) buttons.push(['Share (Mail, AirDrop…)', 'share', 'primary']);
  // A second tap is needed: Safari only opens the share sheet straight after a tap.
  const pick = await ask('PDF ready', file.name, buttons);
  const url = URL.createObjectURL(file);
  if (pick === 'share') {
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) { if (e.name !== 'AbortError') await ask('Sharing did not work', 'Use Save instead, then share it from Files.', [['OK', null]]); }
  } else if (pick === 'save') {
    el('a', { href: url, download: file.name }).click();
  } else if (pick === 'view') {
    window.open(url, '_blank');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------- wiring ----------
$('newBtn').addEventListener('click', newSurvey);
$('back').addEventListener('click', async () => { await save(); showList(); });
$('exportBtn').addEventListener('click', exportPdf);
$('search').addEventListener('input', showList);
$('form').addEventListener('submit', e => e.preventDefault());
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

const startId = location.hash.startsWith('#s-') ? location.hash.slice(3) : null;
startId ? openSurvey(startId) : showList();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('No offline support', e));
}

// Exposed for testing.
window.__survey = { OPTIONS, store, buildSurveyPdf };
}
