// Draws a survey onto an A4 PDF laid out like the original
// "New Roller Shutter Door Form", plus pages of site photos.
'use strict';

const GREY = '#A6A6A6', LINE = '#000000', FAINT = '#BFBFBF', GREEN = '#00E000';

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return `${String(d).padStart(2, '0')}-${mon}-${y}`;
}

async function buildSurveyPdf(s) {
  const pdf = new MiniPDF();
  let logo = null;
  try { logo = await loadJpeg('logo.jpg'); } catch (e) { /* draw without logo */ }

  // Grey label cell with white bold text.
  const label = (txt, x, y, w, h = 11, size = 6.5) => {
    pdf.rect(x, y, w, h, { fill: GREY, stroke: LINE, lw: 0.5 });
    pdf.text(txt, x + 3, y + h - 3, { size, bold: true, color: '#FFFFFF', maxW: w - 5 });
  };
  // White value cell, text centred.
  const value = (txt, x, y, w, h = 11, size = 8, align = 'center') => {
    pdf.rect(x, y, w, h, { stroke: LINE, lw: 0.6 });
    const tx = align === 'center' ? x + w / 2 : x + 3;
    pdf.text(txt, tx, y + h - 2.8, { size, align, maxW: w - 5 });
  };

  // ----- Header -----
  if (logo) pdf.image(logo, 27, 18, 178, 24);
  label('', 252, 18, 209, 22);
  pdf.text('SURVEY COMPLETED BY', 356, 34, { size: 12, color: '#FFFFFF', align: 'center' });
  value(s.completedBy, 461, 18, 107, 22, 11);
  value('NEW ROLLER SHUTTER DOOR FORM', 252, 48, 316, 22, 11);

  // ----- Job details -----
  label('DATE', 25, 82, 57); value(fmtDate(s.date), 82, 82, 134);
  label('CONTACT', 25, 103, 57); value(s.contact, 82, 103, 134);
  label('REFERENCE', 25, 125, 57); value(s.reference, 82, 125, 134);
  label('CLIENT', 252, 82, 72); value(s.client, 324, 82, 244);
  label('SITE ADDRESS', 252, 103, 72); value(s.site, 324, 103, 244);
  label("RESP. REQ'D", 252, 125, 72);
  const resp = [['NEXT DAY', 'Next day', 324, 75], ['2 / 3 DAYS', '2 / 3 days', 399, 71], ['3 DAYS +', '3 days +', 470, 98]];
  for (const [txt, val, x, w] of resp) {
    const on = s.resp === val;
    pdf.rect(x, 125, w, 11, { fill: on ? GREEN : null, stroke: LINE, lw: 0.6 });
    pdf.text(txt, x + w / 2, 133.2, { size: 6.5, align: 'center' });
  }

  // ----- Notes -----
  label('NOTES', 25, 146, 57);
  pdf.rect(25, 146, 543, 44, { stroke: LINE });
  for (let i = 0; i < 3; i++) {
    const y = 157 + i * 11;
    pdf.line(25, y, 568, y, { color: FAINT, lw: 0.4 });
    pdf.text(String(i + 1), 31, y + 8.5, { size: 6, color: '#808080' });
    pdf.text(s.notes?.[i], 46, y + 8.5, { size: 8, maxW: 518 });
  }
  pdf.line(42, 157, 42, 190, { lw: 0.6 });

  // ----- Engineers / access -----
  const grid = [
    [['No. of Engineers', s.engineers], ['Access Equip. Req\'d', s.access], ['Max Working Height', s.maxHeight]],
    [['Est. Site Hours', s.siteHours], ['Est. Total Travel Hours', s.travelHours], ['Induction Needed', s.induction]],
    [['Del. Charges Apply', s.delCharges], ['Hours of Work', s.hours], ['Add. Survey Visit Req\'d', s.addSurvey]],
  ];
  const cols = [[25, 72, 97, 73], [170, 97, 267, 102], [369, 92, 461, 107]];
  grid.forEach((row, r) => row.forEach(([l, v], c) => {
    const [lx, lw, vx, vw] = cols[c], y = 200 + r * 11;
    label(l, lx, y, lw); value(v, vx, y, vw);
  }));

  // ----- Parts -----
  const pr = 10.5, rows = 13;
  label('Qty', 25, 243, 42); label('Description / Part Number', 67, 243, 379); label('Notes', 446, 243, 122);
  pdf.rect(25, 254, 543, pr * rows, { stroke: LINE });
  for (let i = 0; i < rows; i++) {
    const y = 254 + i * pr, p = s.parts?.[i] || {};
    if (i) pdf.line(25, y, 568, y, { color: FAINT, lw: 0.4 });
    pdf.text(p.qty, 28, y + 8, { size: 8, maxW: 37 });
    pdf.text(p.desc, 70, y + 8, { size: 8, maxW: 372 });
    pdf.text(p.notes, 449, y + 8, { size: 8, maxW: 116 });
  }
  pdf.line(67, 254, 67, 254 + pr * rows); pdf.line(446, 254, 446, 254 + pr * rows);

  // ----- Diagram + measurements -----
  pdf.rect(55, 400, 513, 134, { stroke: LINE });
  drawDiagram(pdf, 100, 410);
  const meas = [['SOW', s.sow], ['SOH', s.soh], ['Max A', s.maxA], ['Max B', s.maxB], ['Max C', s.maxC]];
  meas.forEach(([l, v], i) => {
    const y = 413 + i * 23;
    pdf.text(`${l}  =`, 465, y + 9, { size: 8, align: 'right' });
    value(v, 472, y, 45, 12, 8);
    pdf.text('mm', 521, y + 11, { size: 6 });
  });

  // ----- Specification -----
  const left = [
    ['Finished Colour of Door', s.colour], ['Canopy / Fascia / Motor C', s.canopy], ['Fixing Material', s.fixing],
    ['Tube or Direct Drive Motor', s.drive], ["Req'd Handing of Motor", s.handMotor], ["Req'd Handing of Controls", s.handControls],
    ['1ph or 3ph configuration', s.phase], ['CDL or Client for Power', s.power],
  ];
  left.forEach(([l, v], i) => {
    const y = 560 + i * 19.5;
    pdf.text(`${i + 1}.`, 122, y + 8.5, { size: 8.5 });
    pdf.text(l, 137, y + 8, { size: 6.3, maxW: 63 });
    value(v, 202, y, 86, 12, 8);
  });
  const right = [
    [0, 'Detail of Operation', s.operation, 2], [2, 'Fire Rating', s.fire, 1], [3, 'Vision panels / Frames', s.vision, 1],
    [4, 'Additional Steelwork', s.steelwork, 2], [6, 'Additional Door Parts', s.doorParts, 2],
  ];
  for (const [row, l, v, span] of right) {
    const y = 560 + row * 19.5, h = span === 2 ? 31.5 : 12;
    pdf.text(l, 343, y + 8, { size: 6.3, maxW: 120 });
    pdf.rect(469, y, 91, h, { stroke: LINE, lw: 0.6 });
    const lines = pdf.wrap(v, 7.5, 86).slice(0, span === 2 ? 3 : 1);
    lines.forEach((t, j) => pdf.text(t, 514.5, y + 9 + j * 9, { size: lines.length > 1 ? 7.5 : 8, align: 'center', maxW: 87 }));
  }

  // ----- Final notes -----
  pdf.rect(78, 744, 486, 48, { stroke: LINE });
  label('Notes', 78, 744, 45);
  pdf.wrap(s.finalNotes, 7.5, 478).slice(0, 3).forEach((t, j) => pdf.text(t, 82, 764 + j * 9.5, { size: 7.5, maxW: 478 }));

  // ----- Photos: two per page -----
  const photos = s.photos || [];
  for (let i = 0; i < photos.length; i += 2) {
    pdf.addPage();
    if (logo) pdf.image(logo, 27, 18, 134, 18);
    pdf.text('SITE PHOTOS', 568, 30, { size: 11, bold: true, align: 'right' });
    pdf.text([s.client, s.reference, fmtDate(s.date)].filter(Boolean).join('  -  '), 568, 42, { size: 8, align: 'right', color: '#555555', maxW: 380 });
    pdf.line(27, 50, 568, 50, { lw: 0.6 });
    for (let k = 0; k < 2 && i + k < photos.length; k++) {
      const p = photos[i + k], top = 62 + k * 385;
      try {
        const img = await loadJpeg(p.blob);
        const r = pdf.image(img, 27, top, 541, 345);
        pdf.rect(r.x, r.y, r.w, r.h, { stroke: FAINT, lw: 0.5 });
      } catch (e) {
        pdf.rect(27, top, 541, 345, { stroke: FAINT });
        pdf.text('Photo could not be added', 297, top + 175, { align: 'center', color: '#808080' });
      }
      pdf.text(`Photo ${i + k + 1}${p.caption ? ': ' + p.caption : ''}`, 27, top + 360, { size: 9, maxW: 541 });
    }
  }
  return pdf.output();
}

// The roller shutter elevation from the original form, with the A/B/C/SOW/SOH tags.
function drawDiagram(pdf, ox, oy) {
  const L = (x1, y1, x2, y2, o) => pdf.line(ox + x1, oy + y1, ox + x2, oy + y2, o);
  const dash = { dash: [2, 2], lw: 0.5 };
  const tag = (t, x, y, w = 12, h = 10) => {
    pdf.rect(ox + x, oy + y, w, h, { fill: '#FFFFFF', stroke: LINE, lw: 0.5 });
    pdf.text(t, ox + x + w / 2, oy + y + h - 2.6, { size: 6.5, align: 'center' });
  };
  // Opening (heavy) and ground.
  L(57, 116, 57, 22, { lw: 1.5 }); L(57, 22, 213, 22, { lw: 1.5 }); L(213, 22, 213, 116, { lw: 1.5 });
  L(10, 116, 260, 116, { lw: 0.8 });
  // Side room (A, C) and headroom (B) guides.
  L(37, 22, 37, 116, dash); L(233, 22, 233, 116, dash); L(10, 2, 233, 2, dash); L(57, 2, 57, 22, dash);
  L(37, 60, 57, 60, dash); L(213, 60, 233, 60, dash);
  // SOW and SOH dimension lines.
  L(57, 108, 213, 108, dash); L(165, 22, 165, 116, dash);
  tag('B', 66, 0); tag('A', 9, 55); tag('C', 238, 55);
  tag('SOW', 118, 103, 22);
  // Vertical SOH tag.
  pdf.rect(ox + 159, oy + 50, 12, 28, { fill: '#FFFFFF', stroke: LINE, lw: 0.5 });
  ['S', 'O', 'H'].forEach((c, i) => pdf.text(c, ox + 165, oy + 59 + i * 7.5, { size: 6, align: 'center' }));
}
