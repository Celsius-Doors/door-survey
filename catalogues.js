// Catalogues and Manuals panels: browse PDFs beside the survey you're working on.
// Catalogues come from two places:
//   - catalogues/catalogues.json on the website (shared with everyone who uses the app)
//   - PDFs added on this device with "Add catalogue" (kept on this device only)
import * as pdfjs from './lib/pdfjs/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const PDF_OPTS = {
  cMapUrl: new URL('./lib/pdfjs/cmaps/', import.meta.url).href, cMapPacked: true,
  standardFontDataUrl: new URL('./lib/pdfjs/standard_fonts/', import.meta.url).href,
};

const $ = id => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
}

// ---------- storage for catalogues added on this device ----------
let dbp = null;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('door-survey-catalogues', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('files', mode), r = fn(t.objectStore('files'));
    t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error);
  });
}
const local = {
  all: () => tx('readonly', s => s.getAll()),
  put: v => tx('readwrite', s => s.put(v)),
  del: id => tx('readwrite', s => s.delete(id)),
};

// ---------- state ----------
const state = { view: 'list', cat: null, doc: null, zoom: 1, query: '', folder: '' };
let shared = [];
let renderToken = 0;

// PDF sections. Each has its own button in the top bar and its own list on the website.
const KINDS = {
  cat: { title: 'Catalogues', json: 'catalogues/catalogues.json', noun: 'catalogue' },
  man: { title: 'Manuals', json: 'manuals/manuals.json', noun: 'manual' },
};
async function loadShared() {
  try {
    const r = await fetch(KINDS[tab].json, { cache: 'no-cache' });
    const list = r.ok ? await r.json() : [];
    shared = Array.isArray(list) ? list.filter(c => c && c.file).map(c => ({ id: 'web:' + c.file, title: String(c.title || c.file), group: String(c.group || ''), folder: String(c.folder || ''), file: c.file, shared: true })) : [];
  } catch (e) { shared = []; }
}

// ---------- panel ----------
// The side panel shows either Catalogues or Websites, each opened from its own button in the top bar.
let tab = 'cat';
function open(which = tab) {
  document.body.classList.add('cat-open');
  $('catPanel').hidden = false;
  $('catPanel').classList.remove('min');
  placeWindow();
  if (which !== tab) { state.query = ''; state.folder = ''; }
  tab = which;
  $('catBtn').setAttribute('aria-pressed', String(tab === 'cat'));
  $('manBtn').setAttribute('aria-pressed', String(tab === 'man'));
  $('webBtn').setAttribute('aria-pressed', String(tab === 'web'));
  $('catPanel').setAttribute('aria-label', tab === 'web' ? 'Websites' : KINDS[tab].title);
  if (tab === 'web') showWebsites();
  else if (state.view !== 'doc' || state.cat?.kind !== tab) showList();
  else { $('catTitle').textContent = state.cat.title; $('catBack').hidden = false; $('catTools').hidden = false; addPartButton(); drawPages(currentPage()); }
}

// ---------- floating window ----------
// Wide screens: a window that floats over the app. Drag it by the title bar, resize it from the
// bottom-right corner. Where it sits is remembered on this device.
const wide = () => innerWidth >= 700;
const getWin = () => { try { return JSON.parse(localStorage.getItem('catWin') || 'null'); } catch (e) { return null; } };
function placeWindow(win = getWin()) {
  const p = $('catPanel');
  if (!wide()) { for (const k of ['--fx', '--fy', '--fw', '--fh']) p.style.removeProperty(k); return; }
  const W = innerWidth, H = innerHeight;
  let { x, y, w, h } = win || { w: Math.min(520, W * 0.46), h: H - 110, x: W - Math.min(520, W * 0.46) - 16, y: 70 };
  w = Math.max(300, Math.min(w, W - 16)); h = Math.max(240, Math.min(h, H - 16));
  x = Math.max(8 - w + 120, Math.min(x, W - 120)); y = Math.max(8, Math.min(y, H - 52));
  Object.entries({ '--fx': x, '--fy': y, '--fw': w, '--fh': h }).forEach(([k, v]) => p.style.setProperty(k, v + 'px'));
  return { x, y, w, h };
}
function current_() { const r = $('catPanel').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: $('catPanel').classList.contains('min') ? (getWin()?.h || r.height) : r.height }; }
function dragWith(handle, cls, move) {
  handle.addEventListener('pointerdown', e => {
    if (!wide() || e.button > 0 || (cls === 'dragging' && e.target.closest('button, input, a'))) return;
    e.preventDefault();
    const start = current_(), sx = e.clientX, sy = e.clientY, p = $('catPanel');
    p.classList.add(cls);
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const mv = ev => placeWindow(move(start, ev.clientX - sx, ev.clientY - sy));
    const up = () => {
      p.classList.remove(cls);
      handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
      try { localStorage.setItem('catWin', JSON.stringify(current_())); } catch (err) { /* ignore */ }
    };
    handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
dragWith($('catPanel').querySelector('.cathead'), 'dragging', (st, dx, dy) => ({ ...st, x: st.x + dx, y: st.y + dy }));
dragWith($('catGrip'), 'sizing', (st, dx, dy) => ({ ...st, w: st.w + dx, h: st.h + dy }));
// The app says when a survey is opened or closed, so the add buttons match.
addEventListener('surveychange', () => {
  if ($('catPanel').hidden) return;
  if (tab === 'web') showWebsites(); else if (state.view === 'doc') addPartButton();
});
$('catMin').addEventListener('click', () => $('catPanel').classList.toggle('min'));
// Double-click the title bar to shrink it to just the bar, like a Mac window.
$('catPanel').querySelector('.cathead').addEventListener('dblclick', e => { if (wide() && !e.target.closest('button')) $('catPanel').classList.toggle('min'); });
// Redraw the pages at the new width once a resize has finished.
let lastW = 0, roT;
new ResizeObserver(() => {
  const w = $('catBody').clientWidth;
  if (!w || Math.abs(w - lastW) < 8) return;
  lastW = w; clearTimeout(roT);
  roT = setTimeout(() => { if (state.view === 'doc' && state.doc && !$('catPanel').hidden) drawPages(currentPage()); }, 250);
}).observe($('catBody'));
addEventListener('resize', () => { if (!$('catPanel').hidden) placeWindow(); });

// ---------- adding to the survey that is open ----------
const survey = () => window.__survey;
function toast(msg) {
  const t = $('catToast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
}
function addPartButton() { $('catAddPart').hidden = !survey()?.hasSurvey(); }
$('catAddPart').addEventListener('click', () => {
  const d = $('partDlg');
  $('pdQty').value = '1';
  $('pdDesc').value = hits.query || '';
  $('pdNotes').value = state.cat ? `${state.cat.title} p.${currentPage()}` : '';
  d.showModal();
  setTimeout(() => $('pdDesc').focus(), 50);
});
$('pdCancel').addEventListener('click', () => $('partDlg').close());
$('partForm').addEventListener('submit', e => {
  e.preventDefault();
  const part = { qty: $('pdQty').value.trim(), desc: $('pdDesc').value.trim(), notes: $('pdNotes').value.trim() };
  $('partDlg').close();
  if (!part.desc && !part.notes) return;
  const where = survey()?.addToSurvey({ part });
  toast(where ? `Added to ${where}` : 'Open a survey first');
});
function close() {
  document.body.classList.remove('cat-open');
  $('catPanel').hidden = true;
  $('catBtn').setAttribute('aria-pressed', 'false');
  $('manBtn').setAttribute('aria-pressed', 'false');
  $('webBtn').setAttribute('aria-pressed', 'false');
}

// ---------- websites ----------
// Shared sites come from websites.json; sites added in the app are kept on this device.
const myWebsites = () => { try { return JSON.parse(localStorage.getItem('websites') || '[]'); } catch (e) { return []; } };
const saveMyWebsites = list => { try { localStorage.setItem('websites', JSON.stringify(list)); } catch (e) { /* ignore */ } };
const safeUrl = u => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };

async function showWebsites() {
  $('catTitle').textContent = 'Websites';
  $('catBack').hidden = true; $('catTools').hidden = true; $('catOffline').hidden = true;
  let shared = [];
  try { const r = await fetch('websites.json', { cache: 'no-cache' }); shared = r.ok ? await r.json() : []; } catch (e) { /* offline */ }
  if (tab !== 'web') return;
  const mine = myWebsites().map((w, i) => ({ ...w, group: 'Added on this device', mine: i }));
  const all = [...(Array.isArray(shared) ? shared : []), ...mine].map(w => ({ ...w, href: safeUrl(String(w.url || '')) })).filter(w => w.href);
  const groups = new Map();
  for (const w of all) { const g = String(w.group || 'Websites'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(w); }
  const name = el('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Website name' });
  const addr = el('input', { type: 'url', placeholder: 'Address, e.g. example.co.uk', 'aria-label': 'Website address', autocapitalize: 'off', inputMode: 'url' });
  const add = el('form', { class: 'group webadd', onsubmit: e => {
    e.preventDefault();
    const href = safeUrl(addr.value.trim());
    if (!href) { addr.focus(); addr.setCustomValidity('Enter a web address'); addr.reportValidity(); return; }
    saveMyWebsites([...myWebsites(), { title: name.value.trim() || new URL(href).hostname, url: href }]);
    showWebsites();
  } }, el('label', { class: 'frow' }, el('span', { textContent: 'Name' }), name),
     el('label', { class: 'frow' }, el('span', { textContent: 'Address' }), addr),
     el('button', { type: 'submit', class: 'addrow', textContent: 'Add website' }));
  addr.addEventListener('input', () => addr.setCustomValidity(''));
  // While a survey is open: paste a link (e.g. a product page) straight into the survey.
  const onSurvey = !!survey()?.hasSurvey();
  const link = el('input', { type: 'url', placeholder: 'Paste a link', 'aria-label': 'Link to add to the survey', autocapitalize: 'off', inputMode: 'url' });
  const linkName = el('input', { type: 'text', placeholder: 'What it is (optional)', 'aria-label': 'Link description' });
  const addLink = onSurvey ? [el('h3', { class: 'grouphead', textContent: 'Add a link to this survey' }),
    el('form', { class: 'group webadd', onsubmit: e => {
      e.preventDefault();
      const href = safeUrl(link.value.trim());
      if (!href) { link.focus(); return; }
      const where = survey().addToSurvey({ note: [linkName.value.trim(), href].filter(Boolean).join(': ') });
      link.value = ''; linkName.value = '';
      toast(where ? `Link added to ${where}` : 'Open a survey first');
    } }, el('label', { class: 'frow' }, el('span', { textContent: 'Link' }), link),
      el('label', { class: 'frow' }, el('span', { textContent: 'Description' }), linkName),
      el('button', { type: 'submit', class: 'addrow', textContent: 'Add link to survey' }))] : [];
  $('catBody').replaceChildren(...addLink,
    ...[...groups].flatMap(([g, items]) => [
      el('h3', { class: 'grouphead', textContent: g }),
      el('div', { class: 'group' }, items.map(w => el('div', { class: 'catrow' },
        el('a', { class: 'catopen', href: w.href, target: '_blank', rel: 'noopener' },
          el('span', { class: 'webico', 'aria-hidden': 'true', textContent: String(w.title || '?').trim().charAt(0).toUpperCase() }),
          el('span', { class: 'webtxt' }, el('span', { textContent: String(w.title || w.href) }), el('small', { textContent: new URL(w.href).hostname.replace(/^www\./, '') }))),
        onSurvey ? el('button', { type: 'button', class: 'webaddto', textContent: 'Add', 'aria-label': `Add ${w.title} link to survey`,
          onclick: () => { const where = survey().addToSurvey({ note: `${w.title}: ${w.href}` }); toast(where ? `Link added to ${where}` : 'Open a survey first'); } }) : null,
        w.mine !== undefined ? el('button', { type: 'button', class: 'catdel', textContent: 'Remove', 'aria-label': `Remove ${w.title}`,
          onclick: () => { const l = myWebsites(); l.splice(w.mine, 1); saveMyWebsites(l); showWebsites(); } }) : null)))]),
    el('h3', { class: 'grouphead', textContent: 'Add a website' }), add,
    el('p', { class: 'groupfoot', textContent: 'Websites open in a browser window over the app.' + (onSurvey ? ' Copy the address of a page you want, then paste it at the top to add it to the survey.' : ' Open a survey to add links to it.') + ' Sites you add here stay on this device.' }));
}

async function showList() {
  if (tab === 'web') return showWebsites();
  const K = KINDS[tab], kind = tab;
  state.view = 'list';
  $('catTitle').textContent = K.title;
  $('catBack').hidden = true; $('catTools').hidden = true; $('catOffline').hidden = true;
  const body = $('catBody');
  body.replaceChildren(el('p', { class: 'catnote', textContent: 'Loading…' }));
  await loadShared();
  if (tab !== kind) return;
  let mine = [];
  try { mine = (await local.all()).filter(c => (c.kind || 'cat') === kind).map(c => ({ id: c.id, title: c.title, group: 'On this device', local: true })); } catch (e) { /* ignore */ }
  for (const c of [...shared, ...mine]) c.kind = kind;
  const q = state.query.trim().toLowerCase();
  // Shared items can sit in a folder (such as a maker's name). At the top level a folder is one row;
  // tapping it lists what is inside. A search looks through every folder.
  const folder = state.folder || '';
  if (folder && !shared.some(c => c.folder === folder)) state.folder = '';
  const inFolder = state.folder;
  $('catTitle').textContent = inFolder || K.title;
  $('catBack').hidden = !inFolder; $('catAddPart').hidden = true;
  const all = [...shared, ...mine].filter(c => q ? (c.title + ' ' + c.group + ' ' + (c.folder || '')).toLowerCase().includes(q) : (c.folder || '') === inFolder);
  const folders = new Map();
  if (!q && !inFolder) for (const c of shared) if (c.folder) folders.set(c.folder, (folders.get(c.folder) || 0) + 1);
  const groups = new Map();
  for (const c of all) { const g = (q && c.folder ? c.folder + ' · ' : '') + (c.group || K.title); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  const folderRows = folders.size ? [el('h3', { class: 'grouphead', textContent: 'Folders' }),
    el('div', { class: 'group' }, [...folders].map(([f, n]) => el('div', { class: 'catrow' },
      el('button', { type: 'button', class: 'catopen', onclick: () => { state.folder = f; showList(); } },
        el('span', { class: 'catico folder', 'aria-hidden': 'true' }), el('span', { class: 'catname', textContent: f }),
        el('span', { class: 'catcount', textContent: `${n} ${n === 1 ? K.noun : K.noun + 's'}` })))))] : [];

  const search = el('label', { class: 'searchfield' }, el('input', { type: 'search', placeholder: `Search ${K.title.toLowerCase()}`, value: state.query, 'aria-label': `Search ${K.title.toLowerCase()}`,
    oninput: e => { state.query = e.target.value; clearTimeout(search.t); search.t = setTimeout(showList, 250); } }));
  const add = el('label', { class: 'addrow' }, `Add a ${K.noun} PDF from Files`,
    el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, onchange: async e => {
      const files = [...e.target.files]; e.target.value = '';
      for (const f of files) await local.put({ id: 'local:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: f.name.replace(/\.pdf$/i, ''), blob: f, kind, added: Date.now() });
      showList();
    } }));
  body.replaceChildren(search, ...folderRows,
    ...(all.length ? [...groups].flatMap(([g, items]) => [
      el('h3', { class: 'grouphead', textContent: g }),
      el('div', { class: 'group' }, items.map(c => el('div', { class: 'catrow' },
        el('button', { type: 'button', class: 'catopen', onclick: () => openCatalogue(c) },
          el('span', { class: 'catico', 'aria-hidden': 'true', textContent: 'PDF' }), el('span', { textContent: c.title })),
        c.local ? el('button', { type: 'button', class: 'catdel', textContent: 'Remove', 'aria-label': `Remove ${c.title}`, onclick: async () => {
          await local.del(c.id); showList(); } }) : null)))])
      : folderRows.length || inFolder ? [] : [el('p', { class: 'catnote', textContent: q ? `No ${K.title.toLowerCase()} match.` : `No ${K.title.toLowerCase()} yet.` })]),
    ...(inFolder ? [] : [el('h3', { class: 'grouphead', textContent: 'Add' }),
    el('div', { class: 'group' }, add),
    el('p', { class: 'groupfoot', textContent: `${K.title} you add here stay on this device.` })]));
}

async function openCatalogue(c) {
  state.view = 'doc'; state.cat = c; state.zoom = 1;
  $('catTitle').textContent = c.title;
  $('catBack').hidden = false; $('catTools').hidden = false; addPartButton();
  $('catFind').value = '';
  hits.token++; Object.assign(hits, { list: [], byPage: new Map(), index: -1, done: true, query: '' }); showCount();
  const body = $('catBody');
  body.replaceChildren(el('p', { class: 'catnote', textContent: 'Opening…' }));
  try {
    let src;
    if (c.local) { const rec = await tx('readonly', s => s.get(c.id)); src = { data: new Uint8Array(await rec.blob.arrayBuffer()) }; }
    else src = { url: new URL(c.file, location.href).href };
    state.doc?.destroy?.();
    state.doc = await pdfjs.getDocument({ ...src, ...PDF_OPTS }).promise;
  } catch (e) {
    console.error(e);
    body.replaceChildren(el('p', { class: 'catnote', textContent: 'This catalogue could not be opened. If you are offline, open it once with signal so it is saved for next time.' }));
    return;
  }
  drawPages();
  offlineButton();
}

// "Save offline" keeps a full copy of a website catalogue on this device for use with no signal.
const CATS = 'catalogues-v1';
async function offlineButton() {
  const btn = $('catOffline'), c = state.cat;
  if (!c?.shared || !('caches' in window)) { btn.hidden = true; return; }
  const url = new URL(c.file, location.href).href;
  const saved = !!(await (await caches.open(CATS)).match(url));
  btn.hidden = false; btn.disabled = false;
  btn.textContent = saved ? 'Saved offline ✓' : 'Save offline';
  btn.onclick = async () => {
    const cache = await caches.open(CATS);
    if (saved) { await cache.delete(url); return offlineButton(); }
    btn.disabled = true; btn.textContent = 'Saving…';
    try { await cache.add(url); } catch (e) { console.error(e); btn.textContent = 'Could not save'; btn.disabled = false; return; }
    offlineButton();
  };
}

// Draws placeholder boxes for every page, then renders each one as it scrolls into view.
async function drawPages(scrollTo) {
  const token = ++renderToken, doc = state.doc, body = $('catBody');
  const first = await doc.getPage(1);
  const base = first.getViewport({ scale: 1 });
  const width = (body.clientWidth - 24) * state.zoom;
  const pages = el('div', { class: 'catpages' });
  const slots = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const slot = el('div', { class: 'catpage', 'data-n': n, style: `width:${width}px;height:${width * base.height / base.width}px` },
      el('span', { class: 'pnum', textContent: `${n} / ${doc.numPages}` }));
    slots.push(slot); pages.append(slot);
    paintHits(slot, n);
  }
  body.replaceChildren(pages);
  $('catPage').textContent = `${doc.numPages} pages`;
  const obs = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting && !e.target.dataset.done && token === renderToken) {
      e.target.dataset.done = '1';
      renderPage(doc, +e.target.dataset.n, e.target, width, token);
    }
  }, { root: body, rootMargin: '600px 0px' });
  slots.forEach(s => obs.observe(s));
  state.obs?.disconnect(); state.obs = obs;
  if (scrollTo) slots[scrollTo - 1]?.scrollIntoView();
}

async function renderPage(doc, n, slot, width, token) {
  const page = await doc.getPage(n);
  if (token !== renderToken) return;
  const vp1 = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const vp = page.getViewport({ scale: width / vp1.width * dpr });
  const canvas = el('canvas', { width: Math.floor(vp.width), height: Math.floor(vp.height) });
  canvas.style.width = width + 'px';
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  if (token === renderToken) slot.prepend(canvas);
}

function currentPage() {
  const body = $('catBody'), top = body.getBoundingClientRect().top;
  for (const p of body.querySelectorAll('.catpage')) if (p.getBoundingClientRect().bottom > top + 40) return +p.dataset.n;
  return 1;
}

function zoom(f) {
  if (!state.doc) return;
  const keep = currentPage();
  state.zoom = Math.min(4, Math.max(0.5, state.zoom * f));
  drawPages(keep);
}

// Find: highlights every match on the pages themselves, like Preview, with next/previous to jump between them.
// Match boxes are kept as fractions of the page size, so they stay put when zooming.
const hits = { list: [], byPage: new Map(), index: -1, token: 0, done: true };

function paintHits(slot, n) {
  slot.querySelectorAll('.hl').forEach(h => h.remove());
  const cur = hits.list[hits.index];
  for (const r of hits.byPage.get(n) || []) {
    slot.append(el('div', { class: 'hl' + (r === cur ? ' cur' : ''),
      style: `left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%` }));
  }
}
function repaintAll() {
  for (const slot of $('catBody').querySelectorAll('.catpage')) paintHits(slot, +slot.dataset.n);
}
function showCount() {
  const total = hits.list.length;
  $('catCount').textContent = !hits.query ? '' : total ? `${hits.index + 1} of ${total}${hits.done ? '' : '…'}` : hits.done ? 'Not found' : 'Searching…';
  $('catPrev').hidden = $('catNext').hidden = !total;
}
function goTo(i) {
  if (!hits.list.length) return;
  hits.index = (i + hits.list.length) % hits.list.length;
  const r = hits.list[hits.index];
  repaintAll(); showCount();
  const slot = $('catBody').querySelector(`.catpage[data-n="${r.page}"]`);
  if (!slot) return;
  const body = $('catBody');
  const top = slot.offsetTop + r.y * slot.offsetHeight - body.clientHeight / 3;
  const left = slot.offsetLeft + r.x * slot.offsetWidth - body.clientWidth / 3;
  body.scrollTo({ top, left: Math.max(0, left), behavior: 'smooth' });
}

async function find(q) {
  const doc = state.doc;
  const token = ++hits.token;
  Object.assign(hits, { list: [], byPage: new Map(), index: -1, done: false, query: q.trim() });
  repaintAll(); showCount();
  if (!doc || !hits.query) { hits.done = true; showCount(); return; }
  const needle = hits.query.toLowerCase();
  const words = needle.split(/\s+/).filter(Boolean);
  for (let n = 1; n <= doc.numPages; n++) {
    if (token !== hits.token || doc !== state.doc) return;
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const items = (await page.getTextContent()).items.filter(it => it.str);
    const box = (it, from, len) => {
      const t = pdfjs.Util.transform(vp.transform, it.transform);
      const h = Math.hypot(t[2], t[3]) || 10, w = it.width || 0, L = it.str.length || 1;
      const x = t[4] + w * from / L, y = t[5] - h * 0.85;
      return { page: n, x: x / vp.width - 0.002, y: y / vp.height - 0.002, w: Math.max(w * len / L, 4) / vp.width + 0.004, h: h * 1.1 / vp.height + 0.004 };
    };
    const found = [];
    for (const it of items) {
      const low = it.str.toLowerCase();
      for (let k = low.indexOf(needle); k >= 0; k = low.indexOf(needle, k + needle.length)) found.push(box(it, k, needle.length));
    }
    // Phrase split across separate bits of text: mark each word instead.
    if (!found.length && words.length > 1 && items.map(i => i.str).join(' ').toLowerCase().includes(needle)) {
      for (const it of items) { const low = it.str.toLowerCase(); for (const wd of words) { const k = low.indexOf(wd); if (k >= 0) found.push(box(it, k, wd.length)); } }
    }
    if (found.length) {
      hits.byPage.set(n, found); hits.list.push(...found);
      const slot = $('catBody').querySelector(`.catpage[data-n="${n}"]`);
      if (slot) paintHits(slot, n);
      if (hits.index < 0) goTo(0);
    }
    if (n % 5 === 0 || found.length) showCount();
  }
  hits.done = true; showCount();
}

// ---------- wiring ----------
$('catBtn').addEventListener('click', () => ($('catPanel').hidden || tab !== 'cat' ? open('cat') : close()));
$('manBtn').addEventListener('click', () => ($('catPanel').hidden || tab !== 'man' ? open('man') : close()));
$('webBtn').addEventListener('click', () => ($('catPanel').hidden || tab !== 'web' ? open('web') : close()));
$('catClose').addEventListener('click', close);
$('catBack').addEventListener('click', () => {
  if (state.view === 'list') { state.folder = ''; showList(); return; }
  state.doc?.destroy?.(); state.doc = null; renderToken++; showList();
});
$('catZoomIn').addEventListener('click', () => zoom(1.25));
$('catZoomOut').addEventListener('click', () => zoom(0.8));
$('catFind').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (hits.query && hits.query === e.target.value.trim() && hits.list.length) goTo(hits.index + (e.shiftKey ? -1 : 1));
  else find(e.target.value);
});
$('catFind').addEventListener('search', e => { if (!e.target.value) find(''); });
$('catNext').addEventListener('click', () => goTo(hits.index + 1));
$('catPrev').addEventListener('click', () => goTo(hits.index - 1));
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('catPanel').hidden && !document.querySelector('dialog[open]')) close(); });

