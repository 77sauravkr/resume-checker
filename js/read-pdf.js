import { readLayout } from './layout.js';

const BOLD = /bold|black|heavy|semib|demi|cmbx|sfbx|bx\d|[-,]bd/i;
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Where each picture sits on the page, from the drawing instructions. */
function findImages(ops, OPS, page) {
  const images = [], stack = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const area = page.w * page.h;
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args[0]) ctm = mul(ctm, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat) {
      const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3]);
      images.push({ x: Math.min(ctm[4], ctm[4] + ctm[0]), y: Math.min(ctm[5], ctm[5] + ctm[3]), w, h, share: (w * h) / area });
    }
  });
  return images;
}

/** Marks text that cannot be seen, by looking at the rendered pixels behind each piece of text. */
function markInvisible(items, data, width, height, scale, pageH) {
  for (const it of items) {
    if (it.rotated || !it.str.trim()) continue;
    const x0 = Math.max(0, Math.floor(it.x * scale)), x1 = Math.min(width - 1, Math.ceil((it.x + it.w) * scale));
    const y0 = Math.max(0, Math.floor((pageH - it.y - it.size * 0.75) * scale)), y1 = Math.min(height - 1, Math.ceil((pageH - it.y + it.size * 0.1) * scale));
    if (x1 <= x0 || y1 <= y0) { it.invisible = 'off the page'; continue; }
    const lo = [255, 255, 255], hi = [0, 0, 0];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) { const v = data[p + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    }
    if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 14) it.invisible = 'same colour as the background';
  }
}

/**
 * @param bytes  Uint8Array of the file
 * @param env    { pdfjs, makeCanvas(w,h), options } so the same code runs in the browser and in tests
 */
export async function readPdf(bytes, env) {
  const { pdfjs, makeCanvas } = env;
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, fontExtraProperties: true, ...env.options }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException') return { kind: 'pdf', locked: true, pages: [], readers: { best: [], stream: [], across: [] }, columns: [] };
    throw new Error('This PDF is damaged and could not be opened. Export it again and retry.');
  }
  const info = await pdf.getMetadata().then(m => m.info ?? {}).catch(() => ({}));
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 10); n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const [content, ops, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations().catch(() => [])]);
    const fonts = {};
    const fontName = id => {
      if (!(id in fonts)) { try { fonts[id] = page.commonObjs.get(id)?.name ?? ''; } catch { fonts[id] = ''; } }
      return fonts[id];
    };
    const [ox, oy] = [view.viewBox[0], view.viewBox[1]];
    const items = content.items.filter(i => i.str !== undefined && i.str !== '').map(i => {
      const [a, b, c, d, x, y] = i.transform;
      const font = fontName(i.fontName);
      return { str: i.str, x: x - ox, y: y - oy, w: i.width, size: Math.hypot(c, d) || i.height || 10, font, bold: BOLD.test(font), rotated: Math.abs(b) > Math.abs(a) * 0.2, page: n };
    });
    const out = { n, w: view.width, h: view.height, items, links: notes.filter(a => a.url).map(a => a.url), images: findImages(ops, pdfjs.OPS, { w: view.width, h: view.height }) };
    if (makeCanvas) {
      const scale = env.scale ?? 2;
      const vp = page.getViewport({ scale });
      const canvas = makeCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      if (!view.rotation) markInvisible(items, ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, scale, view.height);
      out.canvas = canvas; out.scale = scale;
    }
    pages.push(out);
  }
  return { kind: 'pdf', pages, pageCount: pdf.numPages, links: pages.flatMap(p => p.links), producer: [info.Creator, info.Producer].filter(Boolean).join(' / '), ...readLayout(pages) };
}
