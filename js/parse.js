// Pulls out the fields an ATS tries to fill in: name, contact, sections, jobs, degrees, bullets.
import { headingType, normHeading, unspace } from './headings.js';
import { STRONG } from './words.js';

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const SEASON = '(?:spring|summer|fall|autumn|winter)';
const YEAR = '(?:19|20)\\d{2}';
const POINT = `(?:${MONTH}\\.?,?\\s*(?:\\d{1,2},?\\s+)?['’]?(?:${YEAR}|\\d{2})\\b|${SEASON}\\s+${YEAR}|(?:0?[1-9]|1[0-2])\\s*[/.\\-]\\s*${YEAR}|${YEAR}\\s*[/.\\-]\\s*(?:0[1-9]|1[0-2])(?!\\d)|${YEAR})`;
const NOW = '(?:present|current(?:ly)?|now|ongoing|till date|to date|today|till now|pursuing)';
const RANGE = new RegExp(`(?<![\\w/])(${POINT}|${MONTH})\\s*(?:-|–|—|−|to|until|till)\\s*(${POINT}|${NOW})(?!\\w)`, 'i');
const SINGLE = new RegExp(`(?<![\\w/.$])(${POINT})(?![\\w%])`, 'i');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** -> { y, m, style } with m = null when only a year is given. */
export function parsePoint(s, end = false) {
  const t = s.toLowerCase().trim();
  if (new RegExp(`^${NOW}$`).test(t)) { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth(), style: 'now', now: true }; }
  let m;
  if ((m = t.match(new RegExp(`^(${MONTH})\\.?,?\\s*(?:\\d{1,2},?\\s+)?['’]?(\\d{4}|\\d{2})$`)))) {
    let y = +m[2]; if (y < 100) y += y > 60 ? 1900 : 2000;
    return { y, m: MONTHS.indexOf(m[1].slice(0, 3)), style: m[1].length > 4 || m[1] === 'may' && false ? 'Month YYYY' : 'Mon YYYY' };
  }
  if ((m = t.match(new RegExp(`^(${SEASON})\\s+(\\d{4})$`)))) return { y: +m[2], m: { winter: 0, spring: 2, summer: 5, fall: 8, autumn: 8 }[m[1]], style: 'Season YYYY' };
  if ((m = t.match(/^(\d{1,2})\s*[/.\-]\s*(\d{4})$/))) return { y: +m[2], m: +m[1] - 1, style: 'MM/YYYY' };
  if ((m = t.match(/^(\d{4})\s*[/.\-]\s*(\d{1,2})$/))) return { y: +m[1], m: +m[2] - 1, style: 'MM/YYYY' };
  if ((m = t.match(/^(\d{4})$/))) return { y: +m[1], m: null, style: 'YYYY', end };
  return null;
}
export function findRange(text) {
  const m = text.match(RANGE);
  if (!m) return null;
  let a = parsePoint(m[1]);
  const b = parsePoint(m[2], true);
  // "Jun - Aug 2023": the start borrows the year from the end.
  if (!a && b && new RegExp(`^${MONTH}$`, 'i').test(m[1])) a = { y: b.y, m: MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), style: b.style };
  if (!a || !b) return null;
  return { start: a, end: b, text: m[0], index: m.index };
}

const TITLE = /\b(?:engineer|developer|programmer|manager|analyst|designer|consultant|intern|trainee|architect|administrator|admin|assistant|associate|director|lead|head|officer|specialist|coordinator|executive|scientist|researcher|teacher|tutor|lecturer|professor|instructor|nurse|doctor|physician|pharmacist|therapist|accountant|auditor|technician|supervisor|president|founder|co-?founder|owner|partner|writer|editor|journalist|photographer|artist|producer|representative|agent|advisor|adviser|strategist|marketer|recruiter|operator|clerk|cashier|driver|chef|cook|server|barista|receptionist|secretary|lawyer|attorney|paralegal|counsel|counselor|planner|buyer|controller|tester|qa|sde|sdet|sre|swe|devops|fellow|freelancer?|volunteer|apprentice|ambassador|mentor|member|contributor|captain|chair|principal|librarian|electrician|mechanic|salesperson|sales|vp|cto|ceo|cfo|coo|hr)\b/i;
const ORG = /\b(?:inc|llc|ltd|limited|pvt|corp|corporation|company|co\.|gmbh|plc|llp|technologies|technology|solutions|systems|services|labs?|group|bank|university|college|institute|school|hospital|consulting|consultancy|software|studio|agency|foundation|ventures|partners|industries|enterprises|global|infotech|digital|media|networks)\b/i;
const DEGREE = /\b(?:b\.?\s?(?:e|tech|sc|s|a|com|arch|ed|pharm|b\.?a|c\.?a)\b\.?|m\.?\s?(?:e|tech|sc|s|a|com|b\.?a|c\.?a|ed|phil)\b\.?|bachelor(?:['’]?s)?|master(?:['’]?s)?|ph\.?\s?d\.?|doctorate|diploma|associate(?:['’]?s)? (?:degree|of)|b\.?b\.?a|m\.?b\.?a|b\.?c\.?a|m\.?c\.?a|ll\.?b|ll\.?m|mbbs|high school|higher secondary|senior secondary|secondary school|10\+2|12th|10th|class (?:xii?|x|10|12)|hsc|ssc|intermediate|ged|postgraduate|undergraduate|honou?rs degree)(?!\w)/i;
const SCHOOL = /\b(?:university|college|institute|school|academy|polytechnic|iit|nit|iiit|bits|vit|vidyalaya|vidyapeeth|universit[àäé]\w*|faculty)\b/i;
const EMAIL = /[A-Za-z0-9][A-Za-z0-9._%+\-]*@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}/;
const URL_RE = /(?:https?:\/\/|www\.)[^\s|,;()<>]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|in|io|dev|me|org|net|co|app|ai|tech|xyz|site|online|us|uk|ca|eu|info|page|pro|id|design|codes)(?:\/[^\s|,;()<>]*)?/gi;
// Degrees and products that happen to end like a web address.
const NOT_A_SITE = /^(?:[a-z]{1,2}\.(?:tech|com|in|design|id)|(?:socket|draw|crates)\.io|(?:asp|vb|ado|ml)\.net|(?:monday|booking|amazon|salesforce)\.com)$/i;
export const BULLET_START = /^(?:[•◦▪●○■□‣⁃∙·➢➤►✓✔❖\u2023\uF0B7\uF0A7\uF076\u25AA-\u25FF]\s*|[–—*\-]\s+|o\s+(?=[A-Z]))/;

export function findPhone(text) {
  for (const m of text.matchAll(/(?<![\w./@-])\+?\(?\d[\d\s().\-–]{7,18}\d(?![\w@/])/g)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 14) continue;
    if (/^(?:19|20)\d{2}\D{0,3}(?:19|20)\d{2}/.test(m[0])) continue;
    return m[0].trim();
  }
  return null;
}

const LOCATION = /\b([A-Z][a-zA-Z.]+(?:\s[A-Z][a-zA-Z.]+){0,2}),\s*([A-Z]{2}\b(?:\s+\d{5})?|[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/;

function findName(lines) {
  const top = lines.filter(l => l.page === 1).slice(0, 60);
  const cut = top.findIndex(l => ['experience', 'education', 'projects'].includes(headingType(l.text)));
  const maxSize = Math.max(...top.map(l => l.size), 0);
  let best = null;
  top.forEach((l, i) => {
    const candidates = l.parts.length > 1 ? l.parts.map(p => p.text) : [l.text.split(/\s[|•·]\s/)[0]];
    for (const raw of candidates) {
      const text = unspace(raw).replace(/,?\s*(?:PMP|MBA|CPA|PhD|Ph\.D\.|MD|RN|CFA|PE|Jr\.?|Sr\.?|CSM)\b\.?/g, '').trim();
      const words = text.split(/\s+/);
      if (!/^[\p{L}][\p{L}\s.'’\-]+$/u.test(text) || words.length > 5 || text.length < 3 || text.length > 45) continue;
      if (headingType(text) || /\b(?:resume|curriculum|vitae|cv)\b/i.test(text)) continue;
      let s = 0;
      if (words.length >= 2) s += 3;
      if (words.every(w => /^\p{Lu}/u.test(w))) s += 2; else s -= 3;
      if (l.size >= maxSize - 0.5 && maxSize > 0) s += 5;
      if (l.bold) s += 1;
      s -= Math.min(i, 12) * 0.5;
      if (cut >= 0 && i > cut && l.size < maxSize - 0.5) s -= 5;
      if (TITLE.test(text)) s -= 4;
      if (ORG.test(text)) s -= 4;
      if (!best || s > best.s) best = { s, text, i };
    }
  });
  return best && best.s >= 3 ? best.text : null;
}

function splitSections(lines) {
  const sizes = lines.map(l => l.size).sort((a, b) => a - b);
  const body = sizes[sizes.length >> 1] ?? 10;
  const sections = [{ type: 'top', title: '', lines: [] }];
  const unusual = [];
  lines.forEach((l, i) => {
    const text = l.text.replace(/[:：\-–—_\s]+$/, '').trim();
    const styled = l.bold || l.size > body + 0.6 || (/[A-Z]/.test(text) && text === text.toUpperCase());
    let type = l.parts.length === 1 ? headingType(text) : null;
    // A plain word such as "Languages" or "Work" inside running text is not a title.
    const plain = lines.every(x => !x.bold && x.size === lines[0].size);
    if (type && !styled && !l.styledHeading && !plain) type = null;
    if (type && BULLET_START.test(l.text)) type = null;
    const inlineSkill = type === 'languages' && sections.at(-1).type === 'skills' && !l.bold;
    if (type && !inlineSkill) { sections.push({ type, title: text, lines: [], at: i, spaced: unspace(text) !== text }); return; }
    // Looks like a title but uses a name software will not know.
    if (!type && i > 2 && l.parts.length === 1 && text.length <= 40 && text.split(/\s+/).length <= 5 && /^[A-Z][A-Za-z\s&/'’\-]+$/.test(text) && (l.styledHeading || (text === text.toUpperCase() && text.length > 4 && l.size >= body)) && (l.bold || l.size > body + 0.6 || l.styledHeading)) {
      const peers = lines.filter(x => headingType(x.text) && Math.abs(x.size - l.size) < 0.3 && x.bold === l.bold);
      const caps = peers.filter(x => x.text === x.text.toUpperCase()).length > peers.length / 2;
      if (peers.length >= 2 && (caps === (text === text.toUpperCase()))) {
        unusual.push(text);
        sections.push({ type: 'unknown', title: text, lines: [], at: i });
        return;
      }
    }
    if (l.columnStart && sections.at(-1).type !== 'top') sections.push({ type: 'loose', title: '', lines: [], at: i });
    sections.at(-1).lines.push(l);
  });
  return { sections, unusual, body };
}

/** Joins wrapped lines back into whole bullets. */
export function toBullets(lines) {
  const out = [];
  const marked = lines.some(l => BULLET_START.test(l.text));
  const right = Math.max(0, ...lines.map(l => l.x1));
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter(g => g > 0).sort((a, b) => a - b), step = gaps[Math.floor(gaps.length * 0.2)] ?? 0;
  for (const [k, l] of lines.entries()) {
    if (startsEntry(lines, k)) { if (out.length) out.at(-1).open = false; continue; }
    if (BULLET_START.test(l.text)) out.push({ text: l.text.replace(BULLET_START, '').trim(), open: true, x: l.x0 });
    else if (marked) {
      const prev = out.at(-1);
      if (!prev?.open) continue;
      // Wrapped text continues the bullet; a bold line, a date or a tabbed line starts a new entry.
      if (l.bold || l.parts.length > 1 || findRange(l.text) || (l.x0 && l.x0 < prev.x - 3)) { prev.open = false; continue; }
      prev.text += (/[a-z]-$/.test(prev.text) ? '' : ' ') + l.text;
    } else {
      // No bullet symbols survived, so use punctuation and line width to find where each point ends.
      const prev = out.at(-1);
      if (l.parts.length > 1 || findRange(l.text) || /\s\|\s/.test(l.text)) { if (prev) prev.open = false; continue; }
// Text wraps only when the next word did not fit, so compare that word with the space left over.
      const word = l.text.split(/\s+/)[0], wide = (l.x1 - l.x0) / l.text.length;
      const fits = prev?.x1 && right - prev.x1 > (word.length + 1) * wide;
      const spaced = prev?.y !== undefined && prev.page === l.page && prev.y - l.y > step * 1.2;
      const opener = /^[A-Z]/.test(word) && STRONG.has(word.toLowerCase());
      const wraps = prev?.open && !/[.!;:]$/.test(prev.text) && (/^[a-z(\d]/.test(l.text) || (prev.x1 && !fits && !spaced && !opener));
      if (wraps) { prev.text += ' ' + l.text; prev.x1 = l.x1; prev.y = l.y; }
      else if (l.text.split(/\s+/).length >= 6) out.push({ text: l.text, open: true, x1: l.x1, y: l.y, page: l.page });
      else if (prev) prev.open = false;
    }
  }
  return out.map(b => b.text).filter(t => t.split(/\s+/).length >= 3);
}

const PLACE_ONLY = /^(?:remote|hybrid|on-?site|[A-Z][a-zA-Z.]+(?:\s[A-Z][a-zA-Z.]+){0,2},\s*[A-Z][a-zA-Z]+)$/;
/** A title or employer line, as opposed to a sentence. `loose` accepts plain short lines where one is expected. */
function isEntryLine(l, loose) {
  const words = l.text.split(/\s+/);
  if (BULLET_START.test(l.text) || l.text.length > 90 || words.length > 12 || /[.;]$/.test(l.text) || !/^[A-Z0-9]/.test(l.text)) return false;
  if (STRONG.has(words[0].toLowerCase()) && words.length > 4) return false;
  return loose || l.bold || l.parts.length > 1 || (words.length <= 6 && (TITLE.test(l.text) || ORG.test(l.text) || /\s\|\s/.test(l.text)));
}
const dateOnly = l => { const r = findRange(l.text); return !!r && l.text.replace(r.text, '').replace(/[^A-Za-z0-9]/g, '').length < 3; };
/** True when line k is a title or employer sitting just above a line with dates. */
const startsEntry = (lines, k) => {
  const [a, b, c] = [lines[k], lines[k + 1], lines[k + 2]];
  if (!b || BULLET_START.test(b.text)) return false;
  if (findRange(b.text)) return isEntryLine(a, dateOnly(b) && a.text.split(/\s+/).length <= 6);
  // Title, employer and dates on three separate lines.
  return !!c && dateOnly(c) && isEntryLine(a, false) && isEntryLine(b, true);
};

function parseJobs(lines) {
  const jobs = [];
  const head = l => !BULLET_START.test(l.text);
  const anchors = [];
  lines.forEach((l, i) => {
    if (!head(l)) return;
    const range = findRange(l.text);
    const single = !range && l.parts.length > 1 && l.parts.at(-1).text.match(SINGLE) && l.parts.at(-1).text.length < 30 ? parsePoint(l.parts.at(-1).text.match(SINGLE)[1]) : null;
    if (range || single) anchors.push({ i, range: range ?? { start: single, end: single, text: l.parts.at(-1).text } });
  });
  anchors.forEach((a, n) => {
    const clean = t => t.replace(a.range.text, '').replace(/\(\s*\)/g, '').replace(/^[\s|,•·–—\-]+|[\s|,•·–—\-]+$/g, '').trim();
    const pieces = [];
    const from = n ? anchors[n - 1].i + 1 : 0, to = n + 1 < anchors.length ? anchors[n + 1].i : lines.length;
    const push = l => clean(l.text).split(/\t|\s[|•·]\s|\s[–—]\s|\s-\s/).map(clean).filter(Boolean).forEach(t => pieces.push({ t, bold: l.bold }));
    push(lines[a.i]);
    // Title and employer are often on the lines around the dates. Never borrow a bullet or its wrapped tail.
    const above = [];
    for (let k = a.i - 1; k >= Math.max(from, a.i - 2); k--) { if (!isEntryLine(lines[k], k === 0 || (dateOnly(lines[a.i]) && lines[k].text.split(/\s+/).length <= 8))) break; above.unshift(lines[k]); }
    const named = () => pieces.some(p => TITLE.test(p.t)) && pieces.some(p => !TITLE.test(p.t) && !PLACE_ONLY.test(p.t));
    if (!named()) above.forEach(push);
    const next = lines[a.i + 1];
    if (!named() && next && a.i + 1 < to && isEntryLine(next, true)) push(next);
    const loc = p => LOCATION.test(p.t) && !TITLE.test(p.t) && p.t.replace(LOCATION, '').trim().length < 3 || /^(?:remote|hybrid|on-?site|india|usa|uk)$/i.test(p.t);
    let title = pieces.find(p => TITLE.test(p.t) && !loc(p))?.t ?? null;
    let company = pieces.find(p => p.t !== title && !loc(p) && p.t.length > 1 && !/^\(?(?:remote|hybrid|intern|full[- ]time|part[- ]time|contract|internship)\)?$/i.test(p.t))?.t ?? null;
    // "Northwind, Bengaluru" looks like a place but is an employer when nothing else is.
    if (!company) company = pieces.find(p => p.t !== title && loc(p) && /,/.test(p.t) && !/^(?:[A-Z]{2}|india|usa|uk)$/i.test(p.t.split(',')[0]))?.t.split(',')[0] ?? null;
    const techList = company && (company.match(/,/g) ?? []).length >= 2;
    const m = title?.match(/^(.*?)(?:,\s+|\s+at\s+|\s+@\s+)(.+)$/);
    if (m && (!company || techList)) TITLE.test(m[1]) ? ([title, company] = [m[1], m[2]]) : ([company, title] = [m[1], m[2]]);
    if (company) company = company.replace(/,\s*[A-Z][\w\s]+$/, c => (ORG.test(c) ? c : ''));
    const seg = lines.slice(a.i + 1, to);
    jobs.push({ title: title && title.slice(0, 90), company: company && company.slice(0, 90), ...a.range, bullets: toBullets(seg), line: lines[a.i].text });
  });
  return jobs;
}

function parseEducation(lines) {
  const list = [];
  for (const [i, l] of lines.entries()) {
    if (!DEGREE.test(l.text) && !SCHOOL.test(l.text)) continue;
    const prev = list.at(-1);
    const entry = prev && i - prev.i <= 2 && !(DEGREE.test(l.text) && prev.degree) && !(SCHOOL.test(l.text) && !DEGREE.test(l.text) && prev.school) ? prev : (list.push({ i }), list.at(-1));
    entry.i = i;
    for (const p of l.text.split(/\t|\s[|•·]\s/)) {
      const t = p.replace(RANGE, '').replace(/[\s|,(–-]+$/, '').trim();
      if (DEGREE.test(t) && !entry.degree) entry.degree = t.slice(0, 120);
      else if (SCHOOL.test(t) && !entry.school) entry.school = t.slice(0, 120);
    }
    if (entry.degree && !entry.school && SCHOOL.test(entry.degree)) entry.school = entry.degree.split(/,\s*|\s+(?:at|from)\s+/).find(x => SCHOOL.test(x));
    for (const near of lines.slice(i, i + 2)) { const ys = near.text.match(/(?:19|20)\d{2}/g); if (ys && !entry.year) entry.year = ys.at(-1); }
    const g = lines.slice(i, i + 3).map(x => x.text).join(' ').match(/\b(?:c?gpa|grade|percentage)\b\D{0,8}(\d{1,2}(?:\.\d+)?)(?:\s*\/\s*(\d+))?|\b(\d\.\d{1,2})\s*\/\s*(4|5|10)(?:\.0)?\b/i);
    if (g && !entry.gpa) entry.gpa = g[0];
  }
  return list.filter(e => e.degree || e.school).map(({ i, ...e }) => e);
}

const LEVEL = [[5, /\bph\.?\s?d|doctorate/i], [4, /\bmaster|\bm\.?\s?(?:tech|sc|s|a|e|com|b\.?a|c\.?a|phil)\b|\bllm|postgraduate/i], [3, /\bbachelor|\bb\.?\s?(?:tech|sc|s|a|e|com|arch|b\.?a|c\.?a|pharm|ed)\b|\bllb|mbbs|undergraduate/i], [2, /associate|diploma/i], [1, /high school|secondary|12th|10\+2|hsc|ged|intermediate/i]];
export const degreeLevel = t => LEVEL.find(([, re]) => re.test(t ?? ''))?.[0] ?? 0;

export function parseResume(lines) {
  const text = lines.map(l => l.text).join('\n');
  const { sections, unusual, body } = splitSections(lines);
  const of = type => sections.filter(s => s.type === type).flatMap(s => s.lines);
  const email = text.match(EMAIL)?.[0] ?? null;
  const urls = [...new Set([...text.replace(new RegExp(EMAIL, 'g'), ' ').matchAll(URL_RE)].map(m => m[0].replace(/[.,]+$/, '')).filter(u => !NOT_A_SITE.test(u)))];
  const contactLines = [...sections[0].lines, ...of('contact'), ...of('personal')];
  const topText = contactLines.map(l => l.text).join('\n');
  const expLines = of('experience');
  const jobs = parseJobs(expLines);
  return {
    text, sections, unusual, bodySize: body,
    name: findName(lines), email, phone: findPhone(text),
    location: topText.split(/[\n\t|•·]/).map(s => s.trim().match(LOCATION)).find(m => m && !TITLE.test(m[0]) && !ORG.test(m[0]))?.[0] ?? null,
    urls, linkedin: urls.find(u => /linkedin\.com/i.test(u)) ?? null,
    jobs, education: parseEducation(of('education')),
    bullets: {
      experience: toBullets(expLines),
      projects: toBullets(of('projects')),
      other: toBullets([...of('activities'), ...of('achievements')]),
    },
    has: type => sections.some(s => s.type === type && s.lines.length > 0),
    expLines,
  };
}

/** Months of work, counting overlapping jobs once. */
export function monthsWorked(jobs) {
  const spans = jobs.filter(j => j.start && j.end).map(j => [j.start.y * 12 + (j.start.m ?? 0), j.end.y * 12 + (j.end.m ?? (j.end.y === j.start.y ? 11 : 0))]).filter(([a, b]) => b >= a).sort((a, b) => a[0] - b[0]);
  let total = 0, end = -1;
  for (const [a, b] of spans) { const s = Math.max(a, end + 1); if (b >= s) { total += b - s + 1; end = b; } }
  return total;
}
export { normHeading, TITLE, EMAIL, startsEntry };
