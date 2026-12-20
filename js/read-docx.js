// Reads a .docx by walking its XML, so we can tell which text lives in the page header,
// a table or a text box. Those are the places simple parsers skip.
import { unzipSync, strFromU8 } from '../vendor/fflate.js';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);

/** Minimal XML tree: { tag, at, kids, text } */
export function parseXml(src) {
  const root = { tag: '#root', at: {}, kids: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^>\s]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(src));) {
    const top = stack.at(-1);
    if (m[3]) {
      const at = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) at[a[1]] = decode(a[2] ?? a[3]);
      const node = { tag: m[3], at, kids: [] };
      top.kids.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[6] || m[1]) top.kids.push({ tag: '#text', at: {}, kids: [], text: m[1] ?? decode(m[6]) });
  }
  return root;
}
const find = (n, tag, out = []) => { for (const k of n.kids) { if (k.tag === tag) out.push(k); find(k, tag, out); } return out; };
const child = (n, tag) => n?.kids.find(k => k.tag === tag);
const on = n => n && !['0', 'false', 'none'].includes(n.at['w:val']);

export function readDocx(bytes) {
  let zip;
  try { zip = unzipSync(bytes); } catch { throw new Error('This is not a valid .docx file. Open it in Word or Google Docs, save as .docx and retry.'); }
  const xml = name => zip[name] && parseXml(strFromU8(zip[name]));
  const main = xml('word/document.xml');
  if (!main) throw new Error('This .docx has no document inside it. Save it again from Word or Google Docs.');

  const rels = {};
  for (const name of Object.keys(zip).filter(n => /^word\/_rels\/.*\.rels$/.test(n)))
    for (const r of find(xml(name), 'Relationship')) if (/hyperlink$/.test(r.at.Type ?? '')) rels[name + r.at.Id] = r.at.Target;

  const styles = {};
  const styleDoc = xml('word/styles.xml');
  let baseSize = 11;
  if (styleDoc) {
    const def = find(styleDoc, 'w:docDefaults')[0];
    const sz = def && find(def, 'w:sz')[0];
    if (sz) baseSize = +sz.at['w:val'] / 2;
    for (const s of find(styleDoc, 'w:style')) {
      const rpr = child(s, 'w:rPr');
      styles[s.at['w:styleId']] = { name: child(s, 'w:name')?.at['w:val'] ?? '', bold: on(child(rpr, 'w:b')), size: child(rpr, 'w:sz') ? +child(rpr, 'w:sz').at['w:val'] / 2 : null, numbered: !!child(child(s, 'w:pPr'), 'w:numPr') };
    }
  }

  const blocks = [];         // every paragraph, tagged with where it sits
  let row = 0, tables = 0, textboxes = 0, images = 0, columns = 1;
  const hidden = [];

  const walkPara = (p, where) => {
    const ppr = child(p, 'w:pPr');
    const style = styles[child(ppr, 'w:pStyle')?.at['w:val']] ?? {};
    const isList = !!child(ppr, 'w:numPr') || (style.numbered ?? false);
    let text = '', boldChars = 0, size = 0, unseen = 0;
    const boxes = [];
    const walk = (n, run) => {
      for (const k of n.kids) {
        if (k.tag === 'w:pPr' || k.tag === 'mc:Fallback' || k.tag === 'w:del' || k.tag === 'w:instrText') continue;
        if (k.tag === 'w:txbxContent') { boxes.push(k); textboxes++; continue; }
        if (k.tag === 'a:blip' || k.tag === 'v:imagedata') images++;
        if (k.tag === 'w:r') {
          const rpr = child(k, 'w:rPr');
          walk(k, { bold: child(rpr, 'w:b') ? on(child(rpr, 'w:b')) : style.bold, size: child(rpr, 'w:sz') ? +child(rpr, 'w:sz').at['w:val'] / 2 : style.size ?? baseSize, hidden: on(child(rpr, 'w:vanish')), white: /^f[c-f]f[c-f]f[c-f]$/i.test(child(rpr, 'w:color')?.at['w:val'] ?? ''), shaded: !!child(rpr, 'w:shd') || !!child(rpr, 'w:highlight') || !!child(ppr, 'w:shd') || where.shaded });
        } else if (k.tag === 'w:t') {
          const t = k.kids.map(x => x.text ?? '').join('');
          if (run?.hidden || (run?.white && !run.shaded)) { hidden.push(t); unseen += t.length; }
          text += t;
          if (run?.bold) boldChars += t.length;
          if (run?.size > size) size = run.size;
        } else if (k.tag === 'w:tab' || k.tag === 'w:ptab') text += '\t';
        else if (k.tag === 'w:br' || k.tag === 'w:cr') text += '\n';
        else if (k.tag === 'w:noBreakHyphen') text += '-';
        else walk(k, run);
      }
    };
    walk(p, null);
    const ghost = unseen > text.trim().length * 0.8 && unseen > 0;
    for (const [i, t] of text.split('\n').entries()) {
      if (!t.trim()) continue;
      blocks.push({ text: (isList && i === 0 ? '• ' : '') + t.replace(/\t+/g, '\t').trim(), bold: boldChars > text.length * 0.6, size: size || style.size || baseSize, heading: /^heading|^title/i.test(style.name ?? ''), ghost, ...where });
    }
    for (const b of boxes) walkBlock(b, { ...where, box: true });
  };
  const walkBlock = (n, where) => {
    for (const k of n.kids) {
      if (k.tag === 'w:p') walkPara(k, where);
      else if (k.tag === 'w:tbl') {
        tables++;
        for (const tr of k.kids.filter(x => x.tag === 'w:tr')) {
          row++;
          tr.kids.filter(x => x.tag === 'w:tc').forEach((tc, c) => walkBlock(tc, { ...where, table: tables, row, cell: c, shaded: !!child(child(tc, 'w:tcPr'), 'w:shd') }));
        }
      } else if (['w:sdt', 'w:sdtContent', 'w:smartTag', 'mc:AlternateContent', 'mc:Choice', 'w:ins'].includes(k.tag)) walkBlock(k, where);
    }
  };
  const part = name => { const d = xml(name); if (d) for (const top of d.kids.filter(k => k.tag !== '#text')) walkBlock(top, { zone: /header/.test(name) ? 'header' : 'footer' }); };
  const names = Object.keys(zip);
  names.filter(n => /^word\/header\d*\.xml$/.test(n)).sort().forEach(part);
  const body = find(main, 'w:body')[0] ?? main;
  walkBlock(body, { zone: 'body' });
  names.filter(n => /^word\/footer\d*\.xml$/.test(n)).sort().forEach(part);
  for (const c of find(main, 'w:cols')) columns = Math.max(columns, +(c.at['w:num'] ?? 1));

  const line = (b, i) => ({ text: b.text, parts: b.text.split('\t').map(t => ({ text: t.trim(), bold: b.bold })), bold: b.bold || b.heading, size: b.size, page: 1, x0: 0, x1: 0, y: -i, styledHeading: b.heading, columnStart: b.cell !== undefined && undefined });
  const seen = new Set();
  const unique = blocks.filter(b => b.zone === 'body' || (!seen.has(b.text) && seen.add(b.text)));
  const best = unique.filter(b => !b.ghost).map(line);
  // A simple reader: main text only, no header, footer or text boxes.
  const plain = blocks.filter(b => b.zone === 'body' && !b.box).map(line);
  // Reading table rows straight across.
  const across = [];
  for (const b of unique) {
    const prev = across.at(-1);
    if (b.row && prev?.row === b.row) (prev.cells[b.cell] ??= []).push(b);
    else across.push(b.row ? { row: b.row, cells: { [b.cell]: [b] } } : { only: b });
  }
  const acrossLines = across.flatMap(r => {
    if (r.only) return [r.only];
    const cells = Object.values(r.cells);
    return Array.from({ length: Math.max(...cells.map(c => c.length)) }, (_, i) => {
      const bs = cells.map(c => c[i]).filter(Boolean);
      return { ...bs[0], text: bs.map(b => b.text).join('\t') };
    });
  }).map(line);

  const zoneText = z => blocks.filter(b => b.zone === z).map(b => b.text).join('\n');
  // A layout table has several lines per cell side by side; a simple data grid does not.
  const perRow = across.filter(r => r.cells && Object.keys(r.cells).length > 1 && Object.values(r.cells).filter(c => c.length >= 4).length > 1);
  return {
    kind: 'docx', pages: [], pageCount: null, readers: { best, stream: plain, across: acrossLines }, columns: [],
    links: Object.values(rels),
    docx: { tables, textboxes, images, columns, header: zoneText('header'), footer: zoneText('footer'), boxText: blocks.filter(b => b.box).map(b => b.text).join('\n'), bodyText: plain.map(l => l.text).join('\n'), tableText: blocks.filter(b => b.table).map(b => b.text).join('\n'), layoutTable: perRow.length > 0, layoutExample: perRow.length ? acrossLines.filter(l => l.text.includes('\t')).map(l => l.text.replace(/\t/g, '   '))[0] : '', hidden: hidden.join(' ').trim() },
  };
}

export function readText(text) {
  const lines = text.replace(/\r/g, '').split('\n').map((t, i) => ({ text: t.trim(), parts: t.trim().split(/\t| {3,}/).map(x => ({ text: x.trim(), bold: false })), bold: false, size: 10, page: 1, x0: 0, x1: 0, y: -i })).filter(l => l.text);
  return { kind: 'text', pages: [], pageCount: null, readers: { best: lines, stream: lines, across: lines }, columns: [], links: [] };
}
