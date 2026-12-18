'use strict';
{
// Form definitions and option lists live in forms.js.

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
    $('dlgText').hidden = !text;
    $('dlgBtns').replaceChildren(...buttons.map(([label, val, cls]) =>
      el('button', { type: 'button', class: cls || 'plain', textContent: label, onclick: () => { d.close(); res(val); } })));
    d.onclose = () => res(null);
    d.showModal();
  });
}
const pickForm = (title, text) => ask(title, text,
  [...FORM_ORDER.map(f => [FORMS[f].name, f, 'plain pick']), ['Cancel', null, 'ghost']]);

// ---------- list view ----------
let current = null, saveTimer = null, filter = '';

async function showList() {
  current = null;
  $('formView').hidden = true; $('listView').hidden = false;
  $('back').hidden = true; $('exportBtn').hidden = true; $('saved').textContent = ''; $('formName').textContent = '';
  if (location.hash) history.replaceState(null, '', location.pathname);
  const all = (await store.all()).sort((a, b) => b.updated - a.updated);
  const counts = {};
  for (const s of all) counts[formOf(s)] = (counts[formOf(s)] || 0) + 1;
  $('filters').replaceChildren(...['', ...FORM_ORDER].map(f => el('button', {
    type: 'button', 'aria-pressed': String(filter === f),
    textContent: f ? FORMS[f].short : 'All',
    title: f ? `${FORMS[f].name} (${counts[f] || 0})` : `All (${all.length})`,
    onclick: () => { filter = f; showList(); } })));
  const q = $('search').value.trim().toLowerCase();
  const shown = all.filter(s => (!filter || formOf(s) === filter) &&
    (!q || [s.client, s.site, s.reference, s.contact].join(' ').toLowerCase().includes(q)));
  const list = $('list');
  if (!shown.length) {
    list.replaceChildren(all.length
      ? el('div', { class: 'emptybox' }, el('b', { textContent: 'No results' }), 'Try a different search or form type.')
      : el('div', { class: 'emptybox' }, el('b', { textContent: 'No surveys yet' }), 'Tap New survey to start one.'));
    return;
  }
  // Group by when they were last changed, like Notes and Files.
  const day = 864e5, start = new Date(); start.setHours(0, 0, 0, 0);
  const bucket = t => t >= +start ? 'Today' : t >= start - day ? 'Yesterday' : t >= start - 7 * day ? 'Previous 7 days'
    : t >= start - 30 * day ? 'Previous 30 days' : new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const groups = new Map();
  for (const s of shown) { const k = bucket(s.updated); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  const chev = () => { const d = el('span'); d.innerHTML = '<svg class="chev" viewBox="0 0 9 15" aria-hidden="true"><path d="M1.5 1.5 7.5 7.5 1.5 13.5"/></svg>'; return d.firstChild; };
  list.replaceChildren(...[...groups].flatMap(([title, items]) => [
    el('h2', { class: 'grouphead', textContent: title }),
    el('div', { class: 'group' }, items.map(s => {
      const f = formOf(s);
      const icon = el('span', { class: 'ficon f-' + f }); icon.innerHTML = FORM_ICONS[f]; // fixed markup
      return el('div', { class: 'row' },
        el('button', { class: 'open', onclick: () => openSurvey(s.id) }, icon,
          el('span', {}, el('span', { class: 't', textContent: surveyName(s) }),
            el('span', { class: 's', textContent: [FORMS[f].name, fmtDate(s.date), s.photos?.length ? `${s.photos.length} photo${s.photos.length > 1 ? 's' : ''}` : ''].filter(Boolean).join('  ·  ') })),
          chev()),
        el('button', { class: 'more', 'aria-label': 'More actions', textContent: '⋯', onclick: async () => {
          const act = await ask(surveyName(s), '', [['Copy into a form…', 'copy', 'plain pick'], ['Delete', 'delete', 'danger pick'], ['Cancel', null, 'ghost']]);
          if (act === 'copy') duplicate(s); else if (act === 'delete') remove(s);
        } }));
    }))]));
}

// Small white glyphs for each form's coloured icon.
const FORM_ICONS = {
  roller: '<svg viewBox="0 0 24 24"><path d="M4 5h16M5.5 9h13M5.5 12.5h13M5.5 16h13M5.5 19.5h13M5.5 5v15M18.5 5v15"/></svg>',
  sectional: '<svg viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="1"/><path d="M4.5 8.25h15M4.5 12h15M4.5 15.75h15"/></svg>',
  topend: '<svg viewBox="0 0 24 24"><path d="M3.5 6v14M20.5 6v14M3.5 9h17"/><circle cx="12" cy="9" r="3.2"/></svg>',
  general: '<svg viewBox="0 0 24 24"><rect x="5.5" y="5" width="13" height="16" rx="2"/><path d="M9 5V3.8h6V5M8.5 10h7M8.5 13.5h7M8.5 17h4"/></svg>',
};

// Client - Reference - Site address, as shown on the main list and in PDF file names.
const surveyName = s => [s.client, s.reference, s.site].map(v => (v || '').trim()).filter(Boolean).join(' - ') || 'Untitled survey';

function blank(form) {
  let last = '';
  try { last = localStorage.getItem('completedBy') || ''; } catch (e) { /* ignore */ }
  return { id: uid(), form, created: Date.now(), updated: Date.now(), date: today(), completedBy: last,
    notes: ['', '', ''], parts: [{ qty: '', desc: '', notes: '' }], photos: [] };
}

async function newSurvey() {
  const form = await pickForm('Which form?', '');
  if (!form) return;
  const s = blank(form); await store.put(s); openSurvey(s.id);
}

async function duplicate(s) {
  const form = await pickForm('Copy into which form?',
    'The same form copies everything except photos. A different form copies the job details, notes and labour.');
  if (!form) return;
  let c;
  if (form === formOf(s)) c = structuredClone({ ...s, photos: [] });
  else {
    c = blank(form);
    for (const k of SHARED_KEYS) if (s[k] !== undefined) c[k] = structuredClone(s[k]);
  }
  Object.assign(c, { id: uid(), form, created: Date.now(), updated: Date.now(), date: today(), photos: [] });
  await store.put(c);
  openSurvey(c.id);
}

async function remove(s) {
  const ok = await ask('Delete this survey?', `${surveyName(s)} and its photos will be removed from this device.`,
    [['Cancel', false], ['Delete', true, 'danger']]);
  if (ok) { await store.del(s.id); showList(); }
}

// ---------- form view ----------
async function openSurvey(id) {
  const s = await store.get(id);
  if (!s) return showList();
  current = s;
  history.replaceState(null, '', '#s-' + id);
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

// field: [key, label, type, optionsName, wide, unit]
function field([key, label, type, opts, wide, unit]) {
  const val = getPath(current, key) ?? '';
  const id = 'f-' + key.replace('.', '-');
  const set = e => { setPath(current, key, e.target.value); changed(); };
  let input;
  if (type === 'choice') input = choice(key, OPTIONS[opts], val, label);
  else if (type === 'textarea') input = el('textarea', { id, value: val, oninput: set });
  else input = el('input', { id, type: type === 'number' ? 'text' : type, value: val,
    inputMode: type === 'number' ? 'decimal' : 'text', oninput: set });
  if (unit) input = el('div', { class: 'unit' }, input, el('em', { textContent: unit }));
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

function partsSection(max) {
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
      current.parts.length < max
        ? el('div', {}, el('button', { type: 'button', class: 'plain', textContent: 'Add part',
            onclick: () => { current.parts.push({ qty: '', desc: '', notes: '' }); changed(); draw(); box.querySelectorAll('.prow input')[current.parts.length * 3 - 3]?.focus(); } }))
        : el('small', { textContent: `The form has room for ${max} parts.` }));
  };
  draw();
  return box;
}

function diagramSection(form) {
  const pic = el('div');
  pic.innerHTML = diagramSvg(form.diagram); // fixed markup from forms.js, no user data
  const meas = el('div', { class: 'meas' }, form.meas.map(([k, l]) => el('label', {},
    el('span', { textContent: l }),
    el('input', { id: 'f-' + k, type: 'text', inputMode: 'numeric', value: current[k] ?? '', oninput: e => { current[k] = e.target.value; changed(); } }),
    el('em', { textContent: 'mm' }))));
  return el('div', { class: 'diagram' }, pic, meas);
}

// Spec fields from the form definition, in the order they appear on paper.
function specFields(form) {
  const left = form.spec.left.map(([key, l, opts, unit], i) =>
    [key, `${i + 1}. ${l}`, opts ? 'choice' : unit ? 'number' : 'text', opts, !!opts && OPTIONS[opts].length > 3, unit]);
  const right = form.spec.right.map(([, key, l, opts]) => [key, l, opts ? 'choice' : 'textarea', opts, true]);
  return [...left, ...right, ['finalNotes', 'Notes', 'textarea', null, true]];
}

// Freehand sketch pad (finger or Apple Pencil). Strokes are stored as points from 0 to 1.
function sketchSection() {
  const ratio = SKETCH_BOX.h / SKETCH_BOX.w;
  const cv = el('canvas', { class: 'sketch', 'aria-label': 'Sketch area' });
  let color = '#000000', size = 0.004, drawing = null;
  current.sketch ||= [];
  const paint = () => {
    const w = cv.clientWidth, h = w * ratio, dpr = devicePixelRatio || 1;
    if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#e2e2e2'; c.lineWidth = 1;
    const sq = w / 38;
    c.beginPath();
    for (let x = sq; x < w; x += sq) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = sq; y < h; y += sq) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();
    c.lineCap = c.lineJoin = 'round';
    for (const st of current.sketch) {
      c.strokeStyle = st.color; c.lineWidth = st.size * w;
      c.beginPath();
      st.pts.forEach(([x, y], i) => i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h));
      if (st.pts.length === 1) c.lineTo(st.pts[0][0] * w + 0.1, st.pts[0][1] * h);
      c.stroke();
    }
  };
  const pt = e => { const r = cv.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.height).toFixed(4)]; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    drawing = { color, size, pts: [pt(e)] }; current.sketch.push(drawing); paint();
  });
  cv.addEventListener('pointermove', e => {
    if (!drawing) return;
    const list = e.getCoalescedEvents?.();
    for (const ev of list?.length ? list : [e]) drawing.pts.push(pt(ev));
    paint();
  });
  const end = () => { if (drawing) { drawing = null; changed(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  new ResizeObserver(paint).observe(cv);

  const tools = el('div', { class: 'chips' });
  const tool = (label, c, s) => el('button', { type: 'button', textContent: label, 'aria-pressed': String(color === c && size === s),
    onclick: e => { color = c; size = s; for (const b of tools.querySelectorAll('.t')) b.setAttribute('aria-pressed', String(b === e.target)); }, class: 't' });
  tools.append(tool('Pen', '#000000', 0.004), tool('Thick', '#000000', 0.009), tool('Red', '#D32F2F', 0.004), tool('Eraser', '#FFFFFF', 0.03),
    el('button', { type: 'button', textContent: 'Undo', onclick: () => { current.sketch.pop(); changed(); paint(); } }),
    el('button', { type: 'button', textContent: 'Clear', onclick: async () => {
      if (await ask('Clear the sketch?', '', [['Cancel', false], ['Clear', true, 'danger']])) { current.sketch = []; changed(); paint(); } } }));
  return el('div', { class: 'sketchwrap' }, tools, cv);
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
  const form = FORMS[formOf(current)];
  const grid = fields => el('div', { class: 'grid' }, fields.map(field));
  const sections = [
    ['Job details', grid(JOB_FIELDS)],
    ['Notes', grid(NOTE_FIELDS)],
    form.questions && ['Investigation', grid(form.questions.map(([k, q]) => [k, q, 'textarea', null, true]))],
    ['Labour and access', grid(labourFields(form.access))],
    ['Parts', partsSection(form.parts)],
    form.diagram && ['Measurements', diagramSection(form)],
    form.spec && ['Specification', grid(specFields(form))],
    form.sketch && ['Sketch', sketchSection()],
    ['Site photos', photosSection()],
  ].filter(Boolean);
  $('formName').textContent = form.name;
  $('form').replaceChildren(...sections.map(([title, body]) => el('fieldset', {}, el('legend', { textContent: title }), body)));
}

// ---------- export ----------
function fileName(s) {
  const bits = [surveyName(s), FORMS[formOf(s)].name, s.date].join(' - ');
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
window.__survey = { store, buildSurveyPdf };
}
