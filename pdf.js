// Tiny PDF writer: text (Helvetica), lines, rectangles and JPEG images.
// Coordinates are in points from the top-left of an A4 page (595 x 842).
'use strict';

const PDF_W = 595, PDF_H = 842;

class MiniPDF {
  constructor() {
    this.pages = [];
    this.images = [];
    this.addPage();
    this._ctx = document.createElement('canvas').getContext('2d');
  }

  // Pages are A4 portrait unless a size is given (landscape: addPage(PDF_H, PDF_W)).
  addPage(w = PDF_W, h = PDF_H) { this.ops = []; this.W = w; this.H = h; this.pages.push({ ops: this.ops, w, h }); }

  // ---------- drawing ----------
  static n(v) { return (Math.round(v * 100) / 100).toString(); }
  static rgb(c) {
    const h = c.replace('#', '');
    return [0, 2, 4].map(i => MiniPDF.n(parseInt(h.substr(i, 2), 16) / 255)).join(' ');
  }

  rect(x, y, w, h, { fill = null, stroke = '#000000', lw = 0.6 } = {}) {
    const n = MiniPDF.n;
    let s = `${n(lw)} w `;
    if (fill) s += `${MiniPDF.rgb(fill)} rg `;
    if (stroke) s += `${MiniPDF.rgb(stroke)} RG `;
    s += `${n(x)} ${n(this.H - y - h)} ${n(w)} ${n(h)} re `;
    s += fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.ops.push(s);
  }

  line(x1, y1, x2, y2, { color = '#000000', lw = 0.6, dash = null } = {}) {
    const n = MiniPDF.n;
    this.ops.push(`${dash ? `[${dash.join(' ')}] 0 d ` : ''}${n(lw)} w ${MiniPDF.rgb(color)} RG ${n(x1)} ${n(this.H - y1)} m ${n(x2)} ${n(this.H - y2)} l S${dash ? ' [] 0 d' : ''}`);
  }

  // Freehand stroke through points [[x, y], ...] (page coordinates).
  path(pts, { color = '#000000', lw = 1.2 } = {}) {
    if (!pts.length) return;
    const n = MiniPDF.n;
    const p = pts.length === 1 ? [pts[0], [pts[0][0] + 0.1, pts[0][1]]] : pts;
    this.ops.push(`1 J 1 j ${n(lw)} w ${MiniPDF.rgb(color)} RG ` +
      p.map(([x, y], i) => `${n(x)} ${n(this.H - y)} ${i ? 'l' : 'm'}`).join(' ') + ' S 0 J 0 j');
  }

  // Closed shape through points, filled and/or stroked.
  poly(pts, { fill = null, stroke = '#000000', lw = 0.6 } = {}) {
    const n = MiniPDF.n;
    let s = `${n(lw)} w `;
    if (fill) s += `${MiniPDF.rgb(fill)} rg `;
    if (stroke) s += `${MiniPDF.rgb(stroke)} RG `;
    s += pts.map(([x, y], i) => `${n(x)} ${n(this.H - y)} ${i ? 'l' : 'm'}`).join(' ') + ' h ';
    this.ops.push(s + (fill && stroke ? 'B' : fill ? 'f' : 'S'));
  }

  circle(cx, cy, r, opts) {
    const pts = [];
    for (let i = 0; i < 48; i++) pts.push([cx + r * Math.cos(i * Math.PI / 24), cy + r * Math.sin(i * Math.PI / 24)]);
    this.poly(pts, opts);
  }

  width(str, size, bold) {
    this._ctx.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`;
    return this._ctx.measureText(str).width / 100 * size;
  }

  // Text whose baseline sits at y. align: left | center | right.
  // up: true writes it reading bottom to top, with x the baseline and y the point that align refers to.
  text(str, x, y, { size = 9, bold = false, color = '#000000', align = 'left', maxW = 0, minSize = 5, up = false } = {}) {
    str = MiniPDF.clean(String(str ?? ''));
    if (!str) return;
    if (maxW) {
      while (size > minSize && this.width(str, size, bold) > maxW) size -= 0.5;
      while (str.length > 1 && this.width(str, size, bold) > maxW) str = str.slice(0, -2) + '…';
    }
    const w = this.width(str, size, bold);
    const n = MiniPDF.n;
    if (up) {
      if (align === 'center') y += w / 2;
      else if (align === 'right') y += w;
      this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${MiniPDF.rgb(color)} rg 0 1 -1 0 ${n(x)} ${n(this.H - y)} Tm (${MiniPDF.esc(str)}) Tj ET`);
      return;
    }
    if (align === 'center') x -= w / 2;
    else if (align === 'right') x -= w;
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${MiniPDF.rgb(color)} rg ${n(x)} ${n(this.H - y)} Td (${MiniPDF.esc(str)}) Tj ET`);
  }

  // Wraps text into lines that fit maxW; returns the lines.
  wrap(str, size, maxW, bold = false) {
    const out = [];
    for (const para of MiniPDF.clean(String(str ?? '')).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const t = line ? line + ' ' + word : word;
        if (this.width(t, size, bold) <= maxW || !line) line = t;
        else { out.push(line); line = word; }
      }
      out.push(line);
    }
    return out;
  }

  // Draws a JPEG (bytes: Uint8Array) fitted inside the box, centred.
  image(img, x, y, boxW, boxH) {
    const k = Math.min(boxW / img.w, boxH / img.h);
    const w = img.w * k, h = img.h * k;
    const dx = x + (boxW - w) / 2, dy = y + (boxH - h) / 2;
    let i = this.images.indexOf(img);
    if (i < 0) { this.images.push(img); i = this.images.length - 1; }
    const n = MiniPDF.n;
    this.ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(dx)} ${n(this.H - dy - h)} cm /Im${i} Do Q`);
    return { x: dx, y: dy, w, h };
  }

  // ---------- helpers ----------
  static clean(s) {
    return s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '\u0085').replace(/\r/g, '');
  }
  static esc(s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
  // WinAnsi: Latin-1 range plus a few extras; unknown characters become '?'.
  static bytes(s) {
    const map = { '\u20AC': 0x80, '\u0085': 0x85, '\u2026': 0x85 };
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      out[i] = map[s[i]] ?? (c < 256 ? c : 63);
    }
    return out;
  }

  // ---------- output ----------
  output() {
    const chunks = [], offsets = [];
    let len = 0;
    const push = b => { if (typeof b === 'string') b = MiniPDF.bytes(b); chunks.push(b); len += b.length; };
    const objs = []; // each: array of parts (string | Uint8Array)
    const add = parts => { objs.push(parts); return objs.length; };

    const catalog = add(null), pagesId = add(null);
    const f1 = add(['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
    const f2 = add(['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']);
    const imgIds = this.images.map(img => add([
      `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`,
      img.bytes, '\nendstream']));
    const xobj = imgIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ');
    const pageIds = this.pages.map(({ ops, w, h }) => {
      const body = MiniPDF.bytes(ops.join('\n'));
      const content = add([`<< /Length ${body.length} >>\nstream\n`, body, '\nendstream']);
      return add([`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${content} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${xobj} >> >> >>`]);
    });
    objs[catalog - 1] = [`<< /Type /Catalog /Pages ${pagesId} 0 R >>`];
    objs[pagesId - 1] = [`<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`];

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    objs.forEach((parts, i) => {
      offsets[i] = len;
      push(`${i + 1} 0 obj\n`);
      parts.forEach(push);
      push('\nendobj\n');
    });
    const xref = len;
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`);
    offsets.forEach(o => push(String(o).padStart(10, '0') + ' 00000 n \n'));
    push(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }
}

// Loads a JPEG blob or URL into {bytes, w, h} for MiniPDF.image.
async function loadJpeg(src) {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Read the size from the JPEG's SOF marker.
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xFF) { i++; continue; }
    const m = bytes[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { bytes, h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  throw new Error('Not a JPEG');
}
