'use strict';
{
// Form definitions and option lists live in forms.js.

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined) continue;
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

// Tells the Catalogues window when a survey opens or closes.
let announced = false;
function announce() { if (announced !== !!current) { announced = !!current; dispatchEvent(new Event('surveychange')); } }

// ---------- home screen ----------
async function showHome() {
  current = null;
  if (selecting) { selecting = false; selected.clear(); document.body.classList.remove('selecting'); $('selectBtn').textContent = 'Select'; $('newBtn').hidden = false; $('selBar').hidden = true; }
  $('formView').hidden = true; $('listView').hidden = true; $('homeView').hidden = false;
  $('back').hidden = true; $('exportBtn').hidden = true; $('saved').textContent = ''; $('formName').textContent = ''; $('logo').hidden = false;
  if (location.hash) history.replaceState(null, '', location.pathname);
  announce();
  const all = (await store.all()).sort((a, b) => b.updated - a.updated);
  $('homeCount').textContent = all.length ? `${all.length} saved` : 'None yet';
  const recent = all.slice(0, 3);
  $('recentHead').hidden = !recent.length;
  $('recent').hidden = !recent.length;
  $('recent').replaceChildren(...recent.map(s => {
    const f = formOf(s);
    const icon = el('span', { class: 'ficon f-' + f }); icon.innerHTML = FORM_ICONS[f]; // fixed markup
    const chev = el('span'); chev.innerHTML = '<svg class="chev" viewBox="0 0 9 15" aria-hidden="true"><path d="M1.5 1.5 7.5 7.5 1.5 13.5"/></svg>';
    return el('div', { class: 'row' }, el('button', { class: 'open', onclick: () => openSurvey(s.id) }, icon,
      el('span', {}, el('span', { class: 't', textContent: surveyName(s) }),
        el('span', { class: 's', textContent: [FORMS[f].name, fmtDate(s.date)].join('  ·  ') })), chev.firstChild));
  }));
}
for (const t of document.querySelectorAll('#homeView .tile')) t.addEventListener('click', () => {
  const go = t.dataset.go;
  if (go === 'surveys') showList();
  else document.getElementById({ cat: 'catBtn', man: 'manBtn', web: 'webBtn' }[go]).click();
});
$('homeNew').addEventListener('click', newSurvey);

async function showList() {
  current = null;
  $('formView').hidden = true; $('homeView').hidden = true; $('listView').hidden = false;
  $('back').hidden = false; $('backTxt').textContent = 'Home';
  announce(); $('exportBtn').hidden = true; $('saved').textContent = ''; $('formName').textContent = ''; $('logo').hidden = false;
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
  lastShown = shown;
  for (const id of [...selected]) if (!all.some(s => s.id === id)) selected.delete(id);
  updateSelBar();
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
      const on = selected.has(s.id);
      return el('div', { class: 'row' + (selecting ? ' selecting' : '') + (on ? ' on' : '') },
        el('button', { class: 'open', 'aria-pressed': selecting ? String(on) : null,
          onclick: () => selecting ? toggleSel(s.id) : openSurvey(s.id) },
          selecting ? svgEl('span', 'tick', on ? TICK_ON : TICK_OFF) : null, icon,
          el('span', {}, el('span', { class: 't', textContent: surveyName(s) }),
            el('span', { class: 's', textContent: [FORMS[f].name, fmtDate(s.date), s.photos?.length ? `${s.photos.length} photo${s.photos.length > 1 ? 's' : ''}` : ''].filter(Boolean).join('  ·  ') })),
          selecting ? null : chev()),
        selecting ? null : el('button', { class: 'more', 'aria-label': 'More actions', textContent: '⋯', onclick: async () => {
          const act = await ask(surveyName(s), '', [['Copy into a form…', 'copy', 'plain pick'], ['Delete', 'delete', 'danger pick'], ['Cancel', null, 'ghost']]);
          if (act === 'copy') duplicate(s); else if (act === 'delete') remove(s);
        } }));
    }))]));
}

// ---------- select several surveys ----------
let selecting = false, lastShown = [];
const selected = new Set();
const TICK_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg>';
const TICK_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" class="f"/><path d="M7 12.5l3.2 3.2L17 9"/></svg>';

function setSelecting(on) {
  selecting = on;
  if (!on) selected.clear();
  document.body.classList.toggle('selecting', on);
  $('selectBtn').textContent = on ? 'Done' : 'Select';
  $('newBtn').hidden = on;
  showList();
}
function toggleSel(id) { selected.has(id) ? selected.delete(id) : selected.add(id); showList(); }
function updateSelBar() {
  $('selBar').hidden = !selecting;
  const n = selected.size, allOn = lastShown.length && lastShown.every(s => selected.has(s.id));
  $('selCount').textContent = n ? `${n} selected` : 'Select surveys';
  $('selAll').textContent = allOn ? 'Deselect All' : 'Select All';
  $('selExport').disabled = $('selDelete').disabled = !n;
}
async function chosenSurveys() { return (await store.all()).filter(s => selected.has(s.id)).sort((a, b) => b.updated - a.updated); }

async function exportSelected() {
  const list = await chosenSurveys();
  if (!list.length) return;
  const n = list.length, plural = n > 1 ? 's' : '';
  const how = await ask(`Export ${n} survey${plural}`, 'PDFs are for sending on. A backup file can be restored into the app on another device.',
    [[`PDF${plural}`, 'pdf', 'primary'], ['Backup file', 'backup'], ['Cancel', null, 'ghost']]);
  if (how === 'backup') return backup(list);
  if (how !== 'pdf') return;
  const btn = $('selExport'); btn.disabled = true;
  const files = [];
  try {
    for (const [i, s] of list.entries()) {
      btn.textContent = `PDF ${i + 1} of ${n}…`;
      files.push(new File([await buildSurveyPdf(s)], fileName(s), { type: 'application/pdf' }));
    }
  } catch (e) {
    console.error(e);
    await ask('PDFs could not be made', String(e.message || e), [['OK', null]]);
    return;
  } finally { btn.textContent = 'Export'; updateSelBar(); }
  const canShare = !!navigator.canShare?.({ files });
  const pick = await ask(`${n} PDF${plural} ready`, SAVE_HINT, canShare
    ? [['Share (Mail, AirDrop…)', 'share', 'primary'], ['Save to…', 'save'], ['Cancel', null, 'ghost']]
    : [['Save to…', 'save', 'primary'], ['Cancel', null, 'ghost']]);
  if (pick === 'share') {
    try { await navigator.share({ files, title: `${n} surveys` }); }
    catch (e) { if (e.name !== 'AbortError') await ask('Sharing did not work', 'Try Save to… instead.', [['OK', null]]); }
  } else if (pick === 'save') await saveFiles(files);
}

// ---------- save to a place you choose ----------
// Chrome and Edge on a Mac or PC: the normal Save dialog, so you can pick Google Drive or any folder.
// iPad and iPhone: the share sheet, where "Save to Files" lets you pick Google Drive, iCloud Drive and so on.
// Anything else: a normal download.
const canPickFile = 'showSaveFilePicker' in window, canPickFolder = 'showDirectoryPicker' in window;
const isTouchApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(navigator.userAgent);
const SAVE_HINT = canPickFile ? 'Save to… lets you choose the folder, for example Google Drive.'
  : isTouchApple ? 'Save to… opens the share sheet: choose Save to Files, then Google Drive or another place.'
  : isAndroid ? 'Save to… opens the share menu: choose Drive to save to Google Drive, or Files to pick a folder.'
  : 'Save to… downloads the PDF. To choose the folder each time, turn on "Ask where to save" in your browser settings.';
async function writeTo(handle, file) { const w = await handle.createWritable(); await w.write(file); await w.close(); }
async function saveFiles(files) {
  try {
    if (files.length === 1 && canPickFile) {
      const h = await showSaveFilePicker({ suggestedName: files[0].name, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
      await writeTo(h, files[0]);
      return;
    }
    if (files.length > 1 && canPickFolder) {
      const dir = await showDirectoryPicker({ mode: 'readwrite' });
      for (const f of files) await writeTo(await dir.getFileHandle(f.name, { create: true }), f);
      await ask('Saved', `${files.length} PDFs saved to ${dir.name}.`, [['OK', null]]);
      return;
    }
    if ((isTouchApple || isAndroid) && navigator.canShare?.({ files })) { await navigator.share({ files }); return; }
  } catch (e) {
    if (e.name === 'AbortError') return;
    console.error(e);
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    el('a', { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (files.length > 1) await new Promise(r => setTimeout(r, 400)); // browsers drop downloads started all at once
  }
}

async function deleteSelected() {
  const list = await chosenSurveys();
  if (!list.length) return;
  const n = list.length;
  const ok = await ask(`Delete ${n} survey${n > 1 ? 's' : ''}?`, 'They and their photos will be removed from this device. This cannot be undone, so back them up first if you might need them.',
    [['Cancel', false, 'ghost'], [`Delete ${n}`, true, 'danger']]);
  if (!ok) return;
  for (const s of list) await store.del(s.id);
  setSelecting(false);
}

// Small white glyphs for each form's coloured icon.
const FORM_ICONS = {
  // Roller shutter: coil box on top, guide rails, slatted curtain part-way down, floor.
  roller: '<svg viewBox="0 0 24 24"><rect x="3" y="2.5" width="18" height="4.5" rx="1.2"/><path d="M5 7v14M19 7v14"/><path d="M5 9h14M5 11h14M5 13h14" stroke-width="1.3"/><path d="M5 15.2h14" stroke-width="2.6"/><path d="M11 15.2v1.6h2v-1.6" stroke-width="1.3"/><path d="M2.5 21h19"/></svg>',
  // Sectional overhead: four panels in the opening, windows in the top panel, tracks above.
  sectional: '<svg viewBox="0 0 24 24"><path d="M2.5 21V3.5h19V21"/><rect x="5" y="5.5" width="14" height="3.4" rx="0.5"/><rect x="5" y="9.9" width="14" height="3.4" rx="0.5"/><rect x="5" y="14.3" width="14" height="3.4" rx="0.5"/><rect x="5" y="18.7" width="14" height="2.3" rx="0.5"/><path d="M7.3 7.2h2M11 7.2h2M14.7 7.2h2" stroke-width="1.6"/></svg>',
  // Top end conversion: direct drive motor (gearbox with hollow shaft, motor body, limit box, hand chain).
  topend: '<svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="10.5" height="9.5" rx="1.2"/><circle cx="7.75" cy="11.75" r="2.4"/><circle cx="7.75" cy="11.75" r="0.7" fill="#fff"/><rect x="4.5" y="3.5" width="6.5" height="3.5" rx="0.6"/><rect x="13" y="8.2" width="7" height="7" rx="1.4"/><path d="M15.3 8.4v6.6M17.7 8.4v6.6" stroke-width="1.2"/><path d="M20 10h1.5v3.4H20"/><path d="M4.3 16.5v4.2a1.1 1.1 0 0 0 2.2 0v-4.2" stroke-width="1.4" stroke-dasharray="1.4 1"/></svg>',
  // General survey: sheet of paper with folded corner and a pen.
  // Aluminium hinge door: frame, leaf swung open on its hinges, lever handle.
  hinge: '<svg viewBox="0 0 24 24"><path d="M4 21.5V2.5h16v19"/><path d="M4 2.5 13 5.5v18L4 21.5z" fill="rgba(255,255,255,.25)"/><path d="M10.2 12.6h1.8" stroke-width="2"/><path d="M4.6 6.5h-1.2M4.6 17h-1.2" stroke-width="2"/><path d="M2 21.5h20"/></svg>',
  general: '<svg viewBox="0 0 24 24"><path d="M14 2.5H5.5a1 1 0 0 0-1 1v17a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V12"/><path d="M7.5 7h6M7.5 10.5h5M7.5 14h3.5"/><path d="M19.6 3.4a1.6 1.6 0 0 1 2.3 2.3l-8.2 8.2-3.1.8.8-3.1z"/></svg>',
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
  if (selecting) { selecting = false; selected.clear(); document.body.classList.remove('selecting'); $('selectBtn').textContent = 'Select'; $('newBtn').hidden = false; $('selBar').hidden = true; }
  const s = await store.get(id);
  if (!s) return showList();
  current = s;
  history.replaceState(null, '', '#s-' + id);
  $('listView').hidden = true; $('homeView').hidden = true; $('formView').hidden = false;
  $('back').hidden = false; $('backTxt').textContent = 'Surveys'; $('exportBtn').hidden = false; $('saved').textContent = ''; $('logo').hidden = true;
  renderForm();
  scrollTo(0, 0);
  announce();
}

function changed() {
  current.updated = Date.now();
  $('formSub').textContent = surveyName(current);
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

// field: [key, label, type, optionsName, wide, unit] -> one row of a grouped list
function field([key, label, type, opts, , unit]) {
  const val = getPath(current, key) ?? '';
  const id = 'f-' + key.replace('.', '-');
  const set = e => { setPath(current, key, e.target.value); changed(); };
  if (type === 'choice') {
    return el('div', { class: 'frow stack', role: 'group', 'aria-label': label },
      el('span', { textContent: label }), choice(key, OPTIONS[opts], val, label));
  }
  if (type === 'multi') {
    return el('div', { class: 'frow stack', role: 'group', 'aria-label': label },
      el('span', { textContent: label }), multi(key, OPTIONS[opts], label));
  }
  if (type === 'textarea') {
    return el('label', { class: 'frow stack' }, el('span', { textContent: label }),
      el('textarea', { id, value: val, placeholder: 'Add details', oninput: set }));
  }
  let input = el('input', { id, type: type === 'number' ? 'text' : type, value: val,
    placeholder: type === 'date' ? '' : 'Enter', inputMode: type === 'number' ? 'decimal' : 'text', oninput: set });
  if (unit) input = el('div', { class: 'unit' }, input, el('em', { textContent: unit }));
  return el('label', { class: 'frow' }, el('span', { textContent: label }), input);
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

// Several can be ticked. Stored as text, e.g. "SBD, PAS 24", so it also reads well in the PDF and backups.
const multiVals = v => String(v || '').split(', ').filter(Boolean);
function multi(key, opts, label) {
  const wrap = el('div', { class: 'chips' });
  const picked = () => multiVals(getPath(current, key));
  const other = el('input', { type: 'text', placeholder: 'Other…', 'aria-label': `${label}: other`,
    value: picked().filter(v => !opts.includes(v)).join(', ') });
  const store_ = vals => { setPath(current, key, vals.join(', ')); changed(); };
  const paint = () => {
    const v = picked();
    for (const b of wrap.querySelectorAll('button')) b.setAttribute('aria-pressed', String(v.includes(b.dataset.v)));
    other.classList.toggle('on', v.some(x => !opts.includes(x)));
  };
  for (const o of opts) wrap.append(el('button', { type: 'button', textContent: o, 'data-v': o, onclick: () => {
    let v = picked();
    if (v.includes(o)) v = v.filter(x => x !== o);
    else v = o === 'N/A' ? ['N/A'] : [...v.filter(x => x !== 'N/A'), o];
    store_(v); paint();
  } }));
  other.addEventListener('input', () => {
    const extra = other.value.trim() ? [other.value.trim()] : [];
    store_([...picked().filter(x => opts.includes(x)), ...extra]); paint();
  });
  wrap.append(other);
  paint();
  return wrap;
}

const MINUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-5 9h10v2H7z"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5h2v4h4v2h-4v4h-2v-4H7v-2h4z"/></svg>';
const CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 7.5 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.5L15 4H9Zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"/></svg>';
const svgEl = (tag, cls, markup, props = {}) => { const e = el(tag, { class: cls, ...props }); e.innerHTML = markup; return e; };

function partsSection(max) {
  const box = el('div', { class: 'group parts' });
  const draw = () => {
    current.parts ||= [];
    const add = svgEl('button', 'addrow', PLUS, { type: 'button', disabled: current.parts.length >= max,
      onclick: () => { current.parts.push({ qty: '', desc: '', notes: '' }); changed(); draw(); box.querySelectorAll('.prow input')[current.parts.length * 3 - 3]?.focus(); } });
    add.append(current.parts.length >= max ? `The form has room for ${max} parts` : 'Add part');
    box.replaceChildren(
      el('div', { class: 'prow phead' }, el('span', { textContent: 'Qty' }), el('span', { textContent: 'Description / part no.' }), el('span', { class: 'pn', textContent: 'Notes' })),
      ...current.parts.map((p, i) => el('div', { class: 'prow' },
        el('input', { value: p.qty, placeholder: '1 No.', 'aria-label': `Part ${i + 1} quantity`, oninput: e => { p.qty = e.target.value; changed(); } }),
        el('input', { value: p.desc, placeholder: 'Description', 'aria-label': `Part ${i + 1} description`, oninput: e => { p.desc = e.target.value; changed(); } }),
        el('input', { class: 'pn', value: p.notes, placeholder: 'Notes', 'aria-label': `Part ${i + 1} notes`, oninput: e => { p.notes = e.target.value; changed(); } }),
        svgEl('button', 'del', MINUS, { type: 'button', 'aria-label': `Remove part ${i + 1}`,
          onclick: () => { current.parts.splice(i, 1); changed(); draw(); } }))),
      add);
  };
  draw();
  return box;
}

function diagramSection(form, extra = []) {
  const pic = el('div', { class: 'diagram' });
  pic.innerHTML = diagramSvg(form.diagram); // fixed markup from forms.js, no user data
  return el('div', { class: 'group' }, pic,
    form.meas.map(([k, l]) => field([k, l, 'number', null, false, 'mm'])), extra.map(field));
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
  return el('div', { class: 'group' }, el('div', { class: 'sketchwrap' }, tools, cv));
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
  const box = el('div', { class: 'group' });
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
    const add = svgEl('label', 'addrow addphoto', CAMERA);
    add.append('Take or add photos', fileIn);
    box.replaceChildren(add,
      el('div', { class: 'photos' }, current.photos.map((p, i) => {
        const u = p.blob ? URL.createObjectURL(p.blob) : ''; if (u) urls.push(u);
        const move = d => { const j = i + d; if (j < 0 || j >= current.photos.length) return;
          [current.photos[i], current.photos[j]] = [current.photos[j], current.photos[i]]; changed(); draw(); };
        return el('div', { class: 'photo' },
          el('img', { src: u, alt: p.caption || `Photo ${i + 1}` }),
          el('input', { value: p.caption, placeholder: `Photo ${i + 1} caption`, 'aria-label': `Photo ${i + 1} caption`,
            oninput: e => { p.caption = e.target.value; changed(); } }),
          el('div', { class: 'acts' },
            el('button', { type: 'button', textContent: '‹', 'aria-label': 'Move earlier', onclick: () => move(-1) }),
            el('button', { type: 'button', textContent: '›', 'aria-label': 'Move later', onclick: () => move(1) }),
            el('button', { type: 'button', class: 'rm', textContent: 'Remove', onclick: async () => {
              if (await ask('Remove this photo?', '', [['Cancel', false], ['Remove', true, 'danger']])) {
                current.photos.splice(i, 1); changed(); draw(); } } })));
      })));
  };
  draw();
  return box;
}

let headObs = null;
function renderForm() {
  const form = FORMS[formOf(current)];
  const group = fields => el('div', { class: 'group' }, fields.map(field));
  // Forms with their own sections (hinge door) skip labour, parts and the spec table.
  const own = form.sections?.map(([title, a, b]) => [title, a === 'diagram' ? diagramSection(form, b) : group(a)]);
  const sections = own ? [['Job details', group(JOB_FIELDS)], ['Description of works', group([['works', 'Brief description of the work to be carried out', 'textarea']])], ...own, ['Site photos', photosSection()]] : [
    ['Job details', group(JOB_FIELDS)],
    ['Description of works', group([['works', 'Brief description of the work to be carried out', 'textarea']])],
    ['Notes', group(NOTE_FIELDS)],
    form.questions && ['Investigation', group(form.questions.map(([k, q]) => [k, q, 'textarea']))],
    ['Labour and access', group(labourFields(form.access))],
    ['Parts', partsSection(form.parts)],
    form.diagram && ['Measurements', diagramSection(form)],
    form.spec && ['Specification', group(specFields(form))],
    form.sketch && ['Sketch', sketchSection()],
    ['Site photos', photosSection()],
  ].filter(Boolean);
  $('formTitle').textContent = form.name;
  $('formSub').textContent = surveyName(current);
  $('form').replaceChildren(...sections.flatMap(([title, body]) => [el('h2', { class: 'grouphead', textContent: title }), body]));
  // Show the form name in the bar once the large title scrolls away, like iPadOS.
  headObs?.disconnect();
  headObs = new IntersectionObserver(([e]) => { $('formName').textContent = e.isIntersecting ? '' : form.name; },
    { rootMargin: '-60px 0px 0px 0px' });
  headObs.observe($('formHead'));
}

// ---------- export ----------
function fileName(s) {
  const bits = [surveyName(s), FORMS[formOf(s)].name, s.date].join(' - ');
  return bits.replace(/[\\/:*?"<>|]+/g, '').slice(0, 120) + '.pdf';
}

async function exportPdf() {
  await save();
  const btn = $('exportBtn');
  btn.disabled = true; btn.textContent = 'Making…';
  let blob;
  try { blob = await buildSurveyPdf(current); }
  catch (e) { console.error(e); await ask('PDF could not be made', String(e.message || e), [['OK', null]]); return; }
  finally { btn.disabled = false; btn.textContent = 'Export'; }

  const file = new File([blob], fileName(current), { type: 'application/pdf' });
  const canShare = !!navigator.canShare?.({ files: [file] });
  const buttons = [['Preview', 'view'], ['Save to…', 'save']];
  if (canShare) buttons.push(['Share (Mail, AirDrop…)', 'share', 'primary']);
  // A second tap is needed: Safari only opens the share sheet straight after a tap.
  const pick = await ask('PDF ready', `${file.name}\n${SAVE_HINT}`, buttons);
  const url = URL.createObjectURL(file);
  if (pick === 'share') {
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) { if (e.name !== 'AbortError') await ask('Sharing did not work', 'Use Save instead, then share it from Files.', [['OK', null]]); }
  } else if (pick === 'save') {
    await saveFiles([file]);
  } else if (pick === 'view') {
    window.open(url, '_blank');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------- appearance ----------
const THEME_ICONS = {
  auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>',
};
function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else { delete document.documentElement.dataset.theme; t = 'auto'; }
  try { localStorage.setItem('theme', t); } catch (e) { /* ignore */ }
  $('themeBtn').innerHTML = THEME_ICONS[t];
  $('themeBtn').title = `Appearance: ${t === 'auto' ? 'automatic' : t}`;
}
$('themeBtn').addEventListener('click', async () => {
  const t = await ask('Appearance', '', [['Automatic', 'auto'], ['Light', 'light'], ['Dark', 'dark'], ['Cancel', null, 'ghost']]);
  if (t) applyTheme(t);
});
applyTheme(document.documentElement.dataset.theme || 'auto');

// ---------- backup and restore ----------
// A backup is one JSON file holding every survey, with photos as base64 JPEGs.
const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

function showBackupNote() {
  let t = null;
  try { t = +localStorage.getItem('lastBackup') || null; } catch (e) { /* ignore */ }
  $('backupNote').textContent = (t ? `Last backed up ${new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. ` : 'Not backed up on this device yet. ')
    + 'Save the backup to iCloud Drive so it is safe if this device is lost, or open it on another device to move your surveys.';
}

async function backup(chosen = null) {
  const btn = $('backupBtn');
  const all = chosen || await store.all();
  if (!all.length) { await ask('Nothing to back up', 'There are no surveys on this device yet.', [['OK', null]]); return; }
  btn.disabled = true; btn.textContent = 'Preparing backup…';
  let file;
  try {
    // Built in pieces so a large set of photos never sits in one giant string.
    const parts = [`{"app":"door-survey","version":1,"exported":${Date.now()},"surveys":[`];
    for (const [i, s] of all.entries()) {
      const copy = { ...s, photos: [] };
      for (const p of s.photos || []) copy.photos.push({ ...p, blob: p.blob ? await blobToDataUrl(p.blob) : null });
      parts.push((i ? ',' : '') + JSON.stringify(copy));
    }
    parts.push(']}');
    const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    file = new File(parts, `Door surveys ${chosen ? 'export' : 'backup'} ${stamp}.json`, { type: 'application/json' });
  } catch (e) {
    console.error(e);
    await ask('Backup could not be made', String(e.message || e), [['OK', null]]);
    return;
  } finally { btn.disabled = false; btn.textContent = 'Back up all surveys'; }

  const mb = (file.size / 1048576).toFixed(1);
  const canShare = !!navigator.canShare?.({ files: [file] });
  const buttons = canShare ? [['Save to Files or share', 'share', 'primary'], ['Download', 'save'], ['Cancel', null, 'ghost']]
    : [['Download', 'save', 'primary'], ['Cancel', null, 'ghost']];
  const pick = await ask('Backup ready', `${all.length} survey${all.length > 1 ? 's' : ''}, ${mb} MB. Choose iCloud Drive to keep it safe.`, buttons);
  let done = false;
  if (pick === 'share') {
    try { await navigator.share({ files: [file], title: file.name }); done = true; }
    catch (e) { if (e.name !== 'AbortError') await ask('Sharing did not work', 'Try Download instead.', [['OK', null]]); }
  } else if (pick === 'save') {
    const url = URL.createObjectURL(file);
    el('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    done = true;
  }
  if (done && !chosen) { try { localStorage.setItem('lastBackup', String(Date.now())); } catch (e) { /* ignore */ } showBackupNote(); }
}

async function restore(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data?.app !== 'door-survey' || !Array.isArray(data.surveys)) throw new Error('This is not a door survey backup file.');
  } catch (e) {
    await ask('Could not read that file', e instanceof SyntaxError ? 'This is not a door survey backup file.' : String(e.message || e), [['OK', null]]);
    return;
  }
  const existing = new Map((await store.all()).map(s => [s.id, s]));
  const incoming = data.surveys.filter(s => s && s.id);
  const newer = incoming.filter(s => !existing.has(s.id) || (s.updated || 0) > (existing.get(s.id).updated || 0));
  const skipped = incoming.length - newer.length;
  if (!newer.length) {
    await ask('Already up to date', `All ${incoming.length} surveys in this backup are already on this device.`, [['OK', null]]);
    return;
  }
  const ok = await ask('Restore surveys?',
    `${newer.length} survey${newer.length > 1 ? 's' : ''} will be added or updated.` + (skipped ? ` ${skipped} already on this device will be left as they are.` : '') +
    ' Surveys that are only on this device are kept.', [['Cancel', false, 'ghost'], ['Restore', true, 'primary']]);
  if (!ok) return;
  for (const s of newer) {
    const photos = [];
    for (const p of s.photos || []) {
      try { photos.push({ ...p, blob: p.blob ? await (await fetch(p.blob)).blob() : null }); }
      catch (e) { console.warn('Photo skipped', e); }
    }
    await store.put({ ...s, photos: photos.filter(p => p.blob) });
  }
  await ask('Restore complete', `${newer.length} survey${newer.length > 1 ? 's' : ''} restored.`, [['OK', null]]);
  showList();
}

$('backupBtn').addEventListener('click', backup);
$('restoreIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); });
showBackupNote();

// ---------- report a problem ----------
// The address is set in config.js.
const APP_VERSION = 'v26';
function bugLink() {
  const where = current ? `${FORMS[formOf(current)].name} form` : 'Surveys list';
  const body = ['What happened?', '', '', 'What were you trying to do?', '', '', '---',
    `App version: ${APP_VERSION}`, `Screen: ${where}`, `Time: ${new Date().toLocaleString('en-GB')}`,
    `Device: ${navigator.userAgent}`].join('\n');
  return `mailto:${encodeURIComponent(BUG_EMAIL).replace('%40', '@')}?subject=${encodeURIComponent('Door survey app: problem report')}&body=${encodeURIComponent(body)}`;
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-bug]');
  if (!a) return;
  e.preventDefault();
  location.href = bugLink();
});

// ---------- wiring ----------
$('newBtn').addEventListener('click', newSurvey);
$('selectBtn').addEventListener('click', () => setSelecting(!selecting));
$('selAll').addEventListener('click', () => {
  const allOn = lastShown.every(s => selected.has(s.id));
  for (const s of lastShown) allOn ? selected.delete(s.id) : selected.add(s.id);
  showList();
});
$('selExport').addEventListener('click', exportSelected);
$('selDelete').addEventListener('click', deleteSelected);
$('back').addEventListener('click', async () => { if (current) { await save(); showList(); } else showHome(); });
$('exportBtn').addEventListener('click', exportPdf);
$('search').addEventListener('input', showList);
$('form').addEventListener('submit', e => e.preventDefault());
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

const startId = location.hash.startsWith('#s-') ? location.hash.slice(3) : null;
startId ? openSurvey(startId) : showHome();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  // When a new version takes over, reload once so the latest screens show straight away.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading || current) return; // never reload mid-survey; it updates next time
    reloading = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    // Check for updates whenever the app comes back to the front, not just on a fresh launch.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(e => console.warn('No offline support', e));
}

// ---------- adding from Catalogues and Websites ----------
// Puts a part into the parts list, or a line of text into the notes, of the survey that is open.
// Returns where it went, for the message shown in the window, or null when no survey is open.
function addToSurvey({ part, note }) {
  if (!current) return null;
  const form = FORMS[formOf(current)];
  let where;
  if (part && form.parts) {
    current.parts ||= [];
    const last = current.parts[current.parts.length - 1];
    if (last && !last.qty && !last.desc && !last.notes) Object.assign(last, part);
    else if (current.parts.length < form.parts) current.parts.push(part);
    else note = [part.qty, part.desc, part.notes].filter(Boolean).join(' · ');
    if (!note) where = 'parts';
  } else if (part) note = [part.qty && part.qty + ' x', part.desc, part.notes].filter(Boolean).join(' ');
  if (note) {
    const append = (v, t) => (v ? v.replace(/\s+$/, '') + '\n' : '') + t;
    if (form.sections) { current.comments = append(current.comments, note); where = 'additional comments'; }
    else {
      current.notes ||= ['', '', ''];
      const i = [0, 1, 2].find(k => !current.notes[k]);
      if (i !== undefined) { current.notes[i] = note; where = `note ${i + 1}`; }
      else if (form.spec) { current.finalNotes = append(current.finalNotes, note); where = 'notes'; }
      else { current.notes[2] = current.notes[2] + '; ' + note; where = 'note 3'; }
    }
  }
  const y = scrollY;
  changed(); renderForm(); scrollTo(0, y);
  return where;
}

// Exposed for the Catalogues window, and for testing.
window.__survey = { store, buildSurveyPdf, restore, addToSurvey, hasSurvey: () => !!current, surveyTitle: () => current ? surveyName(current) : '' };
}
