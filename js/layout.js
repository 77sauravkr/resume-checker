// Turns positioned text into lines, three different ways, because real parsers differ:
//   best    column-aware order, what a person would read
//   stream  the order the file stores its text in
//   across  straight across the page, line by line, ignoring columns
import { isKnownHeading, headingType } from './headings.js';

const BULLET = /^[•◦▪●○■□‣⁃∙·➢➤►✓✔❖–—*\-\u2023\uF0B7\uF0A7\uF076\u25AA-\u25FF]$/;
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** Groups a page's items into visual rows, each split into segments at wide gaps. */
export function toRows(items) {
  const usable = items.filter(i => i.str.trim() && !i.rotated);
  const sorted = [...usable].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const row = rows.findLast?.(r => Math.abs(r.y - it.y) <= 0.45 * Math.min(r.size, it.size)) ?? null;
    if (row && rows.length - rows.indexOf(row) <= 3) {
      row.items.push(it);
      if (it.size > row.size) { row.size = it.size; row.y = it.y; }
    } else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    row.segs = [];
    let seg = null;
    for (const it of row.items) {
      const gap = seg ? it.x - seg.x1 : 0;
      const loneBullet = seg && BULLET.test(seg.text.trim());
      if (!seg || (gap > 1.5 * Math.max(it.size, 8) && !loneBullet)) {
        seg = { x0: it.x, x1: it.x + it.w, text: it.str, items: [it], y: row.y, size: it.size, page: it.page };
        row.segs.push(seg);
      } else {
        const space = gap > 0.14 * it.size || loneBullet;
        seg.text += (space && !/\s$/.test(seg.text) && !/^\s/.test(it.str) ? ' ' : '') + it.str;
        seg.x1 = Math.max(seg.x1, it.x + it.w);
        seg.size = Math.max(seg.size, it.size);
        seg.items.push(it);
      }
    }
  }
  return rows;
}

const lineFrom = segs => {
  const items = segs.flatMap(s => s.items);
  const chars = items.reduce((n, i) => n + i.str.length, 0) || 1;
  return {
    text: segs.map(s => s.text.trim()).join('\t'),
    parts: segs.map(s => ({ text: s.text.trim(), bold: s.items.every(i => i.bold || !i.str.trim()) })),
    x0: segs[0].x0, x1: Math.max(...segs.map(s => s.x1)),
    y: segs[0].y, page: segs[0].page,
    size: Math.max(...segs.map(s => s.size)),
    bold: items.reduce((n, i) => n + (i.bold ? i.str.length : 0), 0) / chars > 0.6,
  };
};

const DATEISH = /(?:19|20)\d\d|present|current|\b\d{1,2}\/\d{2,4}\b/i;
const CONTACTISH = /@|\+?\d[\d\s().-]{8,}|linkedin|github/i;

/**
 * Looks for a vertical gutter that separates two real columns. Right-aligned dates,
 * "Label    value" rows and small skill grids also leave a vertical gap, and other
 * checkers flag them by mistake, so each is ruled out explicitly.
 */
export function findColumns(rows, pageWidth) {
  const segs = rows.flatMap(r => r.segs);
  if (segs.length < 12) return null;
  const minX = Math.min(...segs.map(s => s.x0)), maxX = Math.max(...segs.map(s => s.x1));
  const width = maxX - minX;
  if (width < pageWidth * 0.4) return null;
  let best = null;
  for (let x = minX + width * 0.12; x < maxX - width * 0.12; x += 2) {
    let run = [];
    const flush = () => {
      const left = run.flatMap(r => r.segs.filter(s => s.x1 <= x + 1));
      const right = run.flatMap(r => r.segs.filter(s => s.x0 >= x - 1));
      if (left.length >= 5 && right.length >= 5) {
        const score = Math.min(left.length, right.length) * 3 + run.length;
        if (!best || score > best.score + 0.01) best = { x, xEnd: x, run, left, right, score };
        else if (best.run[0] === run[0] && Math.abs(score - best.score) < 0.01) best.xEnd = x;
      }
      run = [];
    };
    for (const row of rows) {
      if (row.segs.some(s => s.x0 < x - 1 && s.x1 > x + 1)) flush();
      else run.push(row);
    }
    flush();
  }
  if (!best) return null;

  const { left, right, run } = best;
  const share = (list, f) => list.filter(f).length / list.length;
  const modeShare = (list, key) => {
    const m = median(list.map(key));
    const counts = list.map(a => share(list, b => Math.abs(key(a) - key(b)) <= 3));
    return Math.max(...counts, share(list, s => Math.abs(key(s) - m) <= 3));
  };
  const heading = s => isKnownHeading(s.text);
  const headings = [...left, ...right].filter(heading).length;
  const avgLen = list => list.reduce((n, s) => n + s.text.length, 0) / list.length;
  // Judge label/value rows only where both sides have text, not on full-width lines above or below.
  const topY = Math.max(...right.map(s => s.y)) + 2, lowY = Math.min(...right.map(s => s.y)) - 2;
  const labels = left.filter(s => s.y <= topY && s.y >= lowY);
  const paired = labels.length ? share(labels, l => right.some(r => Math.abs(r.y - l.y) < 2)) : 0;

  // 1. Dates or places pushed to the right margin.
  if (share(right, s => DATEISH.test(s.text) && s.text.length < 40) > 0.4 && !right.some(heading)) return null;
  const ys = right.map(s => s.y).sort((a, b) => b - a);
  const contiguous = ys.slice(1).filter((y, i) => ys[i] - y <= 2.4 * median(right.map(s => s.size))).length / Math.max(1, ys.length - 1);
  if (contiguous < 0.5 && !right.some(heading)) return null;
  if (avgLen(right) < 26 && modeShare(right, s => s.x1) > 0.6 && modeShare(right, s => s.x0) < 0.5 && !right.some(heading)) return null;
  // 2. "Languages:   Java, Python" or "2021 - 2023   Job title" rows: reading across is correct.
  // "Languages" or "Tools" here is a row label; "Experience" or "Contact" would be a real section.
  const major = s => ['experience', 'education', 'contact', 'summary', 'projects', 'skills'].includes(heading(s) ? headingType(s.text) : null);
  if (paired >= 0.85 && avgLen(labels) <= 26 && ![...labels, ...right].some(major) && !labels.some(s => CONTACTISH.test(s.text))) return null;
  // 3. Short grids with no section inside them read fine either way.
  if (!headings && run.length < 12) return null;
  if (!headings && avgLen(left) < 26 && avgLen(right) < 26) return null;
  // A right-hand column starts each line at the same x.
  if (modeShare(right, s => s.x0) < 0.35) return null;

  return { x: (best.x + best.xEnd) / 2, rows: run, left, right, headings };
}

/** Column-aware reading order for one page. */
function orderPage(rows, pageWidth, depth = 0) {
  const col = depth < 2 ? findColumns(rows, pageWidth) : null;
  if (!col) return { lines: rows.map(r => lineFrom(r.segs)), columns: [] };
  const first = rows.indexOf(col.rows[0]), last = rows.indexOf(col.rows.at(-1));
  const side = keep => col.rows.map(r => ({ ...r, segs: r.segs.filter(keep) })).filter(r => r.segs.length);
  const L = orderPage(side(s => s.x1 <= col.x + 2), pageWidth * 0.6, depth + 1);
  const R = orderPage(side(s => s.x1 > col.x + 2), pageWidth * 0.6, depth + 1);
  const top = orderPage(rows.slice(0, first), pageWidth, depth + 1), bottom = orderPage(rows.slice(last + 1), pageWidth, depth + 1);
  // Mark where a column starts, so a heading's section does not leak into the next column.
  if (R.lines[0]) R.lines[0].columnStart = true;
  if (L.lines[0]) L.lines[0].columnStart = true;
  return {
    lines: [...top.lines, ...L.lines, ...R.lines, ...bottom.lines],
    columns: [...top.columns, { x: col.x, yTop: col.rows[0].y, yBottom: col.rows.at(-1).y, left: col.left, right: col.right, rows: col.rows }, ...L.columns, ...R.columns, ...bottom.columns],
  };
}

function streamLines(items) {
  const lines = [];
  let cur = null;
  for (const it of items) {
    if (!it.str.trim() || it.rotated) continue;
    const prev = cur?.items.at(-1);
    const gap = prev ? it.x - (prev.x + prev.w) : 0;
    if (!cur || Math.abs(prev.y - it.y) > 0.45 * Math.min(prev.size, it.size) || gap < -0.6 * it.size) {
      cur = { x0: it.x, x1: it.x + it.w, y: it.y, size: it.size, page: it.page, items: [it], text: it.str, breaks: [] };
      lines.push(cur);
    } else {
      const wide = gap > 1.5 * Math.max(it.size, 8) && !BULLET.test(cur.text.trim());
      cur.text += wide ? '\t' + it.str : (gap > 0.14 * it.size && !/\s$/.test(cur.text) ? ' ' : '') + it.str;
      cur.items.push(it);
      cur.x1 = Math.max(cur.x1, it.x + it.w);
      cur.size = Math.max(cur.size, it.size);
    }
  }
  return lines.map(l => ({
    text: l.text.trim(), parts: l.text.split('\t').map(t => ({ text: t.trim(), bold: l.items[0].bold })),
    x0: l.x0, x1: l.x1, y: l.y, page: l.page, size: l.size,
    bold: l.items.filter(i => i.bold).length > l.items.length * 0.6,
  }));
}

/** How often the stored order jumps between the two columns. A clean file jumps once or twice. */
function columnJumps(items, col) {
  const owner = new Map();
  col.left.forEach(s => s.items.forEach(i => owner.set(i, 'L')));
  col.right.forEach(s => s.items.forEach(i => owner.set(i, 'R')));
  let prev = null, jumps = 0;
  for (const it of items) {
    const side = owner.get(it);
    if (!side) continue;
    if (prev && side !== prev) jumps++;
    prev = side;
  }
  return jumps;
}

export function readLayout(pages) {
  const best = [], stream = [], across = [], columns = [];
  // Hidden text must not earn skills or matches, unless it is all there is (a scan with a text layer).
  const size = f => pages.flatMap(p => p.items).filter(f).reduce((n, i) => n + i.str.trim().length, 0);
  const skipHidden = size(i => i.invisible) < size(() => true) * 0.5;
  for (const page of pages) {
    const rows = toRows(skipHidden ? page.items.filter(i => !i.invisible) : page.items);
    const ordered = orderPage(rows, page.w);
    best.push(...ordered.lines);
    stream.push(...streamLines(page.items));
    across.push(...toRows(page.items).map(r => lineFrom(r.segs)));
    for (const c of ordered.columns) {
      const merged = c.rows.filter(r => r.segs.some(s => s.x1 <= c.x + 2) && r.segs.some(s => s.x1 > c.x + 2));
      const jumps = columnJumps(page.items, c);
      columns.push({
        page: page.n, x: c.x, yTop: c.yTop, yBottom: c.yBottom,
        mergedRows: merged.length, totalRows: c.rows.length,
        example: merged.map(r => r.segs.map(s => s.text.trim()).join('   ')).sort((a, b) => b.length - a.length)[0] ?? '',
        jumps, streamBroken: jumps > Math.max(3, c.rows.length * 0.15),
      });
    }
  }
  return { readers: { best, stream, across }, columns };
}
