// Draws a survey onto an A4 PDF laid out like the original Celsius Doors
// form for its type, plus pages of site photos.
'use strict';

const GREY = '#A6A6A6', LINE = '#000000', FAINT = '#BFBFBF', GREEN = '#00E000';
// The general survey's sketch area, in points. The on-screen sketch pad uses the same shape.
const SKETCH_BOX = { x: 25, y: 466, w: 543, h: 334 };

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return `${String(d).padStart(2, '0')}-${mon}-${y}`;
}

async function buildSurveyPdf(s) {
  const form = FORMS[formOf(s)];
  const pdf = new MiniPDF();
  let logo = null;
  try { logo = await loadJpeg('logo.jpg'); } catch (e) { /* draw without logo */ }

  // Grey label cell with white bold text.
  const label = (txt, x, y, w, h = 11, size = 6.5) => {
    pdf.rect(x, y, w, h, { fill: GREY, stroke: LINE, lw: 0.5 });
    pdf.text(txt, x + 3, y + h - 3, { size, bold: true, color: '#FFFFFF', maxW: w - 5 });
  };
  // White value cell, text centred.
  const value = (txt, x, y, w, h = 11, size = 8) => {
    pdf.rect(x, y, w, h, { stroke: LINE, lw: 0.6 });
    pdf.text(txt, x + w / 2, y + h - 2.8, { size, align: 'center', maxW: w - 5 });
  };

  // ----- Header -----
  if (logo) pdf.image(logo, 27, 18, 178, 24);
  label('', 252, 18, 209, 22);
  pdf.text('SURVEY COMPLETED BY', 356, 34, { size: 12, color: '#FFFFFF', align: 'center' });
  value(s.completedBy, 461, 18, 107, 22, 11);
  value(form.pdfTitle, 252, 48, 316, 22, 11);

  // ----- Job details -----
  label('DATE', 25, 82, 57); value(fmtDate(s.date), 82, 82, 134);
  label('CONTACT', 25, 103, 57); value(s.contact, 82, 103, 134);
  label('REFERENCE', 25, 125, 57); value(s.reference, 82, 125, 134);
  label('CLIENT', 252, 82, 72); value(s.client, 324, 82, 244);
  label('SITE ADDRESS', 252, 103, 72); value(s.site, 324, 103, 244);
  label("RESP. REQ'D", 252, 125, 72);
  const resp = [['NEXT DAY', 'Next day', 324, 75], ['2 / 3 DAYS', '2 / 3 days', 399, 71], ['3 DAYS +', '3 days +', 470, 98]];
  for (const [txt, val, x, w] of resp) {
    pdf.rect(x, 125, w, 11, { fill: s.resp === val ? GREEN : null, stroke: LINE, lw: 0.6 });
    pdf.text(txt, x + w / 2, 133.2, { size: 6.5, align: 'center' });
  }

  // ----- Description of works -----
  const worksBox = (y, h) => {
    pdf.rect(25, y, 543, h, { stroke: LINE });
    label('', 25, y, 72, h);
    pdf.text('DESCRIPTION', 28, y + 9, { size: 6.5, bold: true, color: '#FFFFFF' });
    pdf.text('OF WORKS', 28, y + 17, { size: 6.5, bold: true, color: '#FFFFFF' });
    pdf.wrap(s.works, 7.5, 462).slice(0, Math.floor((h - 3) / 9)).forEach((t, i) => pdf.text(t, 101, y + 9 + i * 9, { size: 7.5 }));
  };

  if (form.sections) {
    drawHinge(pdf, s, form, label, value, worksBox);
    await drawPhotos(pdf, s, logo);
    return pdf.output();
  }

  worksBox(143, 21);
  const N = 170; // top of the notes box

  // ----- Notes -----
  label('NOTES', 25, N, 57);
  pdf.rect(25, N, 543, 44, { stroke: LINE });
  for (let i = 0; i < 3; i++) {
    const y = N + 11 + i * 11;
    pdf.line(25, y, 568, y, { color: FAINT, lw: 0.4 });
    pdf.text(String(i + 1), 31, y + 8.5, { size: 6, color: '#808080' });
    pdf.text(s.notes?.[i], 46, y + 8.5, { size: 8, maxW: 518 });
  }
  pdf.line(42, N + 11, 42, N + 44, { lw: 0.6 });
  let y = N + 52;

  // ----- Questions (general survey) -----
  if (form.questions) {
    y = N + 44;
    for (const [key, q] of form.questions) {
      pdf.rect(25, y, 543, 22, { stroke: LINE });
      pdf.text(q, 28, y + 8, { size: 6.5 });
      pdf.line(25, y + 11, 568, y + 11, { color: FAINT, lw: 0.4 });
      pdf.text(s[key], 28, y + 19.5, { size: 8, maxW: 537 });
      y += 22;
    }
    y += 6;
  }

  // ----- Engineers / access -----
  const access = form.access === 'Access required' ? 'Access Required' : "Access Equip. Req'd";
  const grid = [
    [['No. of Engineers', s.engineers], [access, s.access], ['Max Working Height', s.maxHeight]],
    [['Est. Site Hours', s.siteHours], ['Est. Total Travel Hours', s.travelHours], ['Induction Needed', s.induction]],
    [['Del. Charges Apply', s.delCharges], ['Hours of Work', s.hours], ["Add. Survey Visit Req'd", s.addSurvey]],
  ];
  const cols = [[25, 72, 97, 73], [170, 97, 267, 102], [369, 92, 461, 107]];
  grid.forEach((row, r) => row.forEach(([l, v], c) => {
    const [lx, lw, vx, vw] = cols[c];
    label(l, lx, y + r * 11, lw); value(v, vx, y + r * 11, vw);
  }));
  y += 39;

  // ----- Parts ----- (rows shrink a little if needed to fit above the diagram or sketch)
  const rows = form.parts, limit = form.sketch ? SKETCH_BOX.y - 6 : 396;
  const pr = Math.min(10.5, (limit - y - 11) / rows), ts = pr < 10 ? 7.5 : 8;
  label('Qty', 25, y, 42); label('Description / Part Number', 67, y, 379); label('Notes', 446, y, 122);
  y += 11;
  pdf.rect(25, y, 543, pr * rows, { stroke: LINE });
  for (let i = 0; i < rows; i++) {
    const ry = y + i * pr, p = s.parts?.[i] || {};
    if (i) pdf.line(25, ry, 568, ry, { color: FAINT, lw: 0.4 });
    pdf.text(p.qty, 28, ry + pr - 2.5, { size: ts, maxW: 37 });
    pdf.text(p.desc, 70, ry + pr - 2.5, { size: ts, maxW: 372 });
    pdf.text(p.notes, 449, ry + pr - 2.5, { size: ts, maxW: 116 });
  }
  pdf.line(67, y, 67, y + pr * rows); pdf.line(446, y, 446, y + pr * rows);

  // General survey: the sketch box only shows when something is drawn. With no sketch, the first
  // photo takes its place; with neither, the space is left empty.
  let firstPhoto = 0;
  if (form.sketch) {
    if (s.sketch?.some(st => st.pts?.length)) drawSketch(pdf, s.sketch);
    else if (s.photos?.length && await drawPhotoIn(pdf, s.photos[0], 1, SKETCH_BOX.x, SKETCH_BOX.y, SKETCH_BOX.w, SKETCH_BOX.h - 16)) firstPhoto = 1;
  }
  if (form.diagram) drawLowerHalf(pdf, s, form, label, value);
  await drawPhotos(pdf, s, logo, firstPhoto);
  return pdf.output();
}

// Diagram, measurements, specification and notes (roller, sectional, top end).
function drawLowerHalf(pdf, s, form, label, value) {
  pdf.rect(55, 400, 513, 140, { stroke: LINE });
  const d = DIAGRAMS[form.diagram];
  const k = Math.min(1, 340 / d.w, 120 / d.h);
  drawDiagramPdf(pdf, d, 60 + (340 - d.w * k) / 2, 410 + (120 - d.h * k) / 2, k);
  const step = form.meas.length > 5 ? 21 : 23;
  form.meas.forEach(([key, l], i) => {
    const my = 410 + i * step;
    pdf.text(`${l}  =`, 465, my + 9, { size: 8, align: 'right' });
    value(s[key], 472, my, 45, 12, 8);
    pdf.text('mm', 521, my + 11, { size: 6 });
  });

  form.spec.left.forEach(([key, l, , unit], i) => {
    const sy = 560 + i * 19.5;
    pdf.text(`${i + 1}.`, 122, sy + 8.5, { size: 8.5 });
    pdf.text(l, 137, sy + 8, { size: 6.3, maxW: 63 });
    value(s[key], 202, sy, unit ? 78 : 86, 12, 8);
    if (unit) pdf.text(unit, 283, sy + 11, { size: 6 });
  });
  for (const [row, key, l, , span] of form.spec.right) {
    const sy = 560 + row * 19.5, h = span === 2 ? 31.5 : 12;
    pdf.text(l, 343, sy + 8, { size: 6.3, maxW: 120 });
    pdf.rect(469, sy, 91, h, { stroke: LINE, lw: 0.6 });
    const lines = pdf.wrap(s[key], 7.5, 86).slice(0, span === 2 ? 3 : 1);
    lines.forEach((t, j) => pdf.text(t, 514.5, sy + 9 + j * 9, { size: lines.length > 1 ? 7.5 : 8, align: 'center', maxW: 87 }));
  }

  pdf.rect(78, 744, 486, 48, { stroke: LINE });
  label('Notes', 78, 744, 45);
  pdf.wrap(s.finalNotes, 7.5, 478).slice(0, 3).forEach((t, j) => pdf.text(t, 82, 764 + j * 9.5, { size: 7.5, maxW: 478 }));
}

// Aluminium hinge door: two columns like the hinge door site survey sheet.
function drawHinge(pdf, s, form, label, value, worksBox) {
  const DARK = '#4D4D4D';
  // Tall labels read from the top, like the paper form.
  const tall = (t, x, y, w, h) => { if (h <= 13) return label(t, x, y, w, h);
    label('', x, y, w, h); pdf.text(t, x + 3, y + 9.5, { size: 6.5, bold: true, color: '#FFFFFF', maxW: w - 5 }); };
  const bar = (t, x, y, w) => { pdf.rect(x, y, w, 16, { fill: DARK }); pdf.text(t, x + 5, y + 11.5, { size: 10, bold: true, color: '#FFFFFF' }); };
  // A text row: grey label, white box.
  const row = (l, v, x, y, w, lw = 72, h = 13) => { label(l, x, y, lw, h); value(v, x + lw, y, w - lw, h); };
  // A box with a unit, e.g. "1200  mm".
  const unitBox = (l, v, unit, x, y, w, lw = 60) => {
    label(l, x, y, lw, 13); pdf.rect(x + lw, y, w - lw, 13, { stroke: LINE, lw: 0.6 });
    pdf.text(v, x + lw + (w - lw - 18) / 2, y + 10, { size: 8, align: 'center', maxW: w - lw - 22 });
    pdf.text(unit, x + w - 3, y + 9.5, { size: 6, align: 'right', color: '#555555' });
  };
  // Tick boxes: every option on the paper form, ticked ones filled green. Wraps onto more lines.
  const ticks = (l, val, opts, x, y, w, lw = 72) => {
    const chosen = String(val || '').split(', ').filter(Boolean);
    const extra = chosen.filter(c => !opts.includes(c));
    const items = [...opts, ...(extra.length ? ['Other: ' + extra.join(', ')] : [])];
    let cx = x + lw + 5, cy = y + 4, lines = 1;
    for (const o of items) {
      const tw = pdf.width(o, 7) + 16;
      if (cx + tw > x + w && cx > x + lw + 5) { cx = x + lw + 5; cy += 12; lines++; }
      const on = o.startsWith('Other: ') || chosen.includes(o);
      pdf.rect(cx, cy, 7, 7, { fill: on ? GREEN : null, stroke: LINE, lw: 0.5 });
      pdf.text(o, cx + 10, cy + 6.3, { size: 7, maxW: x + w - cx - 12 });
      cx += tw + 6;
    }
    const h = 6 + lines * 12;
    tall(l, x, y, lw, h);
    pdf.rect(x, y, w, h, { stroke: LINE, lw: 0.6 });
    return y + h;
  };
  const L = 25, R = 303, W = 265;
  let y = 146;

  // ----- Left column -----
  bar('Delivery Details', L, y, W); y += 20;
  tall('Delivery Address', L, y, 72, 24); pdf.rect(L + 72, y, W - 72, 24, { stroke: LINE, lw: 0.6 });
  pdf.wrap(s.delAddress, 8, W - 80).slice(0, 2).forEach((t, i) => pdf.text(t, L + 76, y + 10 + i * 9.5, { size: 8 }));
  y += 24;
  row('Delivery Postcode', s.delPostcode, L, y, W); y += 13;
  row('Company Name', s.company, L, y, W); y += 13;
  row('Phone Number', s.phone, L, y, W); y += 19;

  bar('Door Requirements', L, y, W); y += 20;
  y = ticks('Door Leafs', s.leafs, OPTIONS.leafs, L, y, W);
  y = ticks('Top & Side Panels', s.panelPos, OPTIONS.panelPos, L, y, W);
  y = ticks('Panel Type', s.panelType, OPTIONS.panelType, L, y, W);
  unitBox('Panel Width', s.panelW, 'mm', L, y, W / 2, 50); unitBox('Panel Height', s.panelH, 'mm', L + W / 2, y, W / 2, 50); y += 13;
  y = ticks('If Glazed', s.panelGlazing, OPTIONS.glazing, L, y, W);
  y = ticks('Door Location', s.location, OPTIONS.location, L, y, W);
  y = ticks('Door Type', s.doorType, OPTIONS.hingeType, L, y, W);
  row('RAL Colour', s.ral, L, y, W); y += 13;
  y = ticks('Door Handing', s.handing, OPTIONS.hingeHanding, L, y, W);
  const leftEnd = y;

  // ----- Right column -----
  y = 146;
  unitBox('Structural Width', s.structW, 'mm', R, y, W / 2, 55); unitBox('Structural Height', s.structH, 'mm', R + W / 2, y, W / 2, 55); y += 13;
  pdf.rect(R, y, W, 150, { stroke: LINE, lw: 0.6 });
  const d = DIAGRAMS[form.diagram], k = Math.min(1, (W - 20) / d.w, 136 / d.h);
  drawDiagramPdf(pdf, d, R + (W - d.w * k) / 2, y + (150 - d.h * k) / 2, k);
  y += 150;
  row('Substrate Material', s.substrate, R, y, W); y += 19;

  bar('Optional Extras', R, y, W); y += 20;
  y = ticks('Security Rating', s.security, OPTIONS.security, R, y, W);
  unitBox('Acoustic Rating', s.acoustic, 'dB', R, y, W, 72); y += 13;
  unitBox('U-Value Rating', s.uValue, 'W/m²K', R, y, W, 72); y += 13;
  y = ticks('Fire Rating', s.fireRating, OPTIONS.hingeFire, R, y, W);
  y = ticks('Louvre Panels', s.louvre, OPTIONS.louvre, R, y, W);
  unitBox('Louvre Width', s.louvreW, 'mm', R, y, W / 2, 50); unitBox('Louvre Height', s.louvreH, 'mm', R + W / 2, y, W / 2, 50); y += 13;
  y = ticks('Vision Panels', s.vision, OPTIONS.visionPanel, R, y, W);
  unitBox('Vision Width', s.visionW, 'mm', R, y, W / 2, 50); unitBox('Vision Height', s.visionH, 'mm', R + W / 2, y, W / 2, 50); y += 13;

  // ----- Additional comments, full width to the foot of the page -----
  const wTop = Math.max(leftEnd, y) + 10;
  worksBox(wTop, 39);
  const cTop = wTop + 49, cH = 800 - cTop;
  bar('Additional Comments', L, cTop, 543);
  pdf.text('e.g. specific hardware', 568 - 5, cTop + 11, { size: 7, color: '#DDDDDD', align: 'right' });
  pdf.rect(L, cTop + 16, 543, cH - 16, { stroke: LINE, lw: 0.6 });
  pdf.wrap(s.comments, 8.5, 533).slice(0, Math.floor((cH - 24) / 11)).forEach((t, i) => pdf.text(t, L + 5, cTop + 29 + i * 11, { size: 8.5 }));
}

function drawDiagramPdf(pdf, d, ox, oy, k) {
  const st = { heavy: { lw: 1.5 }, thin: { lw: 0.8 }, dash: { dash: [2, 2], lw: 0.5 } };
  for (const [x1, y1, x2, y2, style] of d.lines) pdf.line(ox + x1 * k, oy + y1 * k, ox + x2 * k, oy + y2 * k, st[style]);
  for (const [t, x, y, w, h, vert] of d.tags) {
    pdf.rect(ox + x * k, oy + y * k, w * k, h * k, { fill: '#FFFFFF', stroke: LINE, lw: 0.5 });
    if (vert) [...t].forEach((c, i) => pdf.text(c, ox + (x + w / 2) * k, oy + (y + 9 + i * 7.5) * k, { size: 6, align: 'center' }));
    else pdf.text(t, ox + (x + w / 2) * k, oy + (y + h - 2.6) * k, { size: 6.5, align: 'center' });
  }
}

// Squared sketch area with the freehand drawing on top.
function drawSketch(pdf, strokes) {
  const b = SKETCH_BOX, sq = b.w / 38;
  for (let x = b.x + sq; x < b.x + b.w - 1; x += sq) pdf.line(x, b.y, x, b.y + b.h, { color: '#D9D9D9', lw: 0.3 });
  for (let y = b.y + sq; y < b.y + b.h - 1; y += sq) pdf.line(b.x, y, b.x + b.w, y, { color: '#D9D9D9', lw: 0.3 });
  pdf.rect(b.x, b.y, b.w, b.h, { stroke: LINE });
  for (const st of strokes || []) {
    pdf.path(st.pts.map(([x, y]) => [b.x + x * b.w, b.y + y * b.h]),
      { color: st.color || '#000000', lw: (st.size || 0.004) * b.w });
  }
}

// One photo fitted into a box, with its caption underneath. Returns false if it could not be read.
async function drawPhotoIn(pdf, p, n, x, y, w, h) {
  try {
    const img = await loadJpeg(p.blob);
    const r = pdf.image(img, x, y, w, h);
    pdf.rect(r.x, r.y, r.w, r.h, { stroke: FAINT, lw: 0.5 });
    pdf.text(`Photo ${n}${p.caption ? ': ' + p.caption : ''}`, r.x, r.y + r.h + 11, { size: 9, maxW: w });
    return true;
  } catch (e) { return false; }
}

// Photos: two per page after the form, starting from photo number `from` (counted from 0).
async function drawPhotos(pdf, s, logo, from = 0) {
  const photos = s.photos || [];
  for (let i = from; i < photos.length; i += 2) {
    pdf.addPage();
    if (logo) pdf.image(logo, 27, 18, 134, 18);
    pdf.text('SITE PHOTOS', 568, 30, { size: 11, bold: true, align: 'right' });
    pdf.text([s.client, s.reference, fmtDate(s.date)].filter(Boolean).join('  -  '), 568, 42, { size: 8, align: 'right', color: '#555555', maxW: 380 });
    pdf.line(27, 50, 568, 50, { lw: 0.6 });
    for (let k = 0; k < 2 && i + k < photos.length; k++) {
      const p = photos[i + k], top = 62 + k * 385;
      let left = 27;
      try {
        const img = await loadJpeg(p.blob);
        const r = pdf.image(img, 27, top, 541, 345);
        pdf.rect(r.x, r.y, r.w, r.h, { stroke: FAINT, lw: 0.5 });
        left = r.x;
      } catch (e) {
        pdf.rect(27, top, 541, 345, { stroke: FAINT });
        pdf.text('Photo could not be added', 297, top + 175, { align: 'center', color: '#808080' });
      }
      pdf.text(`Photo ${i + k + 1}${p.caption ? ': ' + p.caption : ''}`, left, top + 360, { size: 9, maxW: 541 });
    }
  }
}

// Same diagram as SVG markup for the screen (fixed data only, no user text).
function diagramSvg(name) {
  const d = DIAGRAMS[name];
  const st = { heavy: 'stroke-width="3"', thin: 'stroke-width="1.5"', dash: 'stroke-width="1" stroke-dasharray="3 3"' };
  const lines = d.lines.map(([a, b, c, e, s]) => `<path d="M${a} ${b}L${c} ${e}" ${st[s]}/>`).join('');
  const boxes = d.tags.map(([, x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('');
  const texts = d.tags.map(([t, x, y, w, h, v]) => v
    ? [...t].map((c, i) => `<text x="${x + w / 2}" y="${y + 9 + i * 8}">${c}</text>`).join('')
    : `<text x="${x + w / 2}" y="${y + h - 2.5}">${t}</text>`).join('');
  return `<svg viewBox="-2 -2 ${d.w + 4} ${d.h + 4}" role="img" aria-label="Door diagram showing where each measurement is taken" fill="none" stroke="currentColor">` +
    lines + `<g fill="var(--card)" stroke-width="1">${boxes}</g>` +
    `<g fill="currentColor" stroke="none" font-size="8" text-anchor="middle">${texts}</g></svg>`;
}
