import { readPdf } from './read-pdf.js';
import { readDocx, readText } from './read-docx.js';
import { checkResume, overallScore } from './check.js';
import { booleanSearch } from './match.js';
import { detectAts } from './ats.js';
import { cleanDocx, cleanBlocks } from './export.js';
import { hasNumber } from './checks.js';
import { WEAK } from './words.js';
import { getKey, setKey, rewriteBullet } from './ai.js';

const $ = s => document.querySelector(s);
const app = $('#app'), dialog = $('#dialog');
/** Builds elements. Text is always set as text, so nothing in a resume or advert can run as code. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
const say = t => { $('#live').textContent = t; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off: history is not kept */ } } };
const tone = s => (s === null || s === undefined ? 't-none' : s >= 80 ? 't-good' : s >= 60 ? 't-warn' : 't-bad');
const save = (data, name, type) => { const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

const S = { file: null, pasted: '', job: '', link: '', title: '', doc: null, report: null, view: 'page', tab: 'fix', dismissed: new Set(), ignore: new Set(), edit: null, other: null, query: '', alts: new Map(), saved: null };

let pdfjs;
async function open(file) {
  if (/\.doc$/i.test(file.name)) throw new Error('Old .doc files cannot be read here. Open it in Word and save it as .docx or PDF.');
  if (/\.(?:png|jpe?g|webp|heic)$/i.test(file.name)) throw new Error('This is a picture. Hiring software cannot read a picture, so upload the PDF or Word file.');
  if (file.size > 25 * 1048576) throw new Error('This file is over 25 MB. A resume should be under 2.5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const magic = String.fromCharCode(...bytes.slice(0, 5));
  if (magic === '%PDF-' || /\.pdf$/i.test(file.name)) {
    pdfjs ??= await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    return readPdf(bytes, { pdfjs, makeCanvas: (w, h2) => Object.assign(document.createElement('canvas'), { width: w, height: h2 }), options: { standardFontDataUrl: new URL('../vendor/standard_fonts/', import.meta.url).href } });
  }
  if (magic.startsWith('PK')) return readDocx(bytes);
  if (/\.(?:txt|md)$/i.test(file.name)) return readText(new TextDecoder().decode(bytes));
  throw new Error('Use a PDF, Word (.docx) or text file.');
}

// --- Start -------------------------------------------------------------------------------------
function renderStart(error) {
  $('#actions').hidden = false;
  $('#actions').replaceChildren(h('button', { class: 'btn', onclick: () => renderHistory(true) }, 'History'), h('button', { class: 'btn', onclick: howItWorks }, 'How scoring works'));
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt,.md', class: 'sr', id: 'file', onchange: e => pick(e.target.files[0]) });
  const pick = f => { if (f) { S.file = f; S.pasted = ''; renderStart(); } };
  const drop = h('div', { class: 'drop' + (S.file ? ' has' : ''),
    ondragover: e => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'),
    ondrop: e => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer.files[0]); } },
  S.file ? [h('strong', {}, S.file.name), h('span', { class: 'dim' }, `${Math.max(1, Math.round(S.file.size / 1024))} KB`)] : [h('strong', {}, 'Drop your resume here'), h('span', { class: 'dim' }, 'PDF, Word (.docx) or text')],
  input, h('button', { class: 'btn', type: 'button', onclick: () => input.click() }, S.file ? 'Choose another file' : 'Choose a file'),
  !S.file && h('button', { class: 'link', type: 'button', onclick: () => { drop.replaceWith(paste); paste.focus(); } }, 'or paste the text'));
  const paste = h('textarea', { class: 'tall', 'aria-label': 'Resume text', placeholder: 'Paste your resume text. Layout checks need the real file.', oninput: e => { S.pasted = e.target.value; S.file = null; } });
  paste.value = S.pasted;
  const atsBox = h('div', {});
  const showAts = () => atsBox.replaceChildren(...[atsCard(S.link)].filter(Boolean));
  const job = h('textarea', { class: 'tall', id: 'job', placeholder: 'Paste the whole advert, including requirements. Leave empty to check the resume alone.', oninput: e => { S.job = e.target.value; } });
  job.value = S.job;
  const link = h('input', { type: 'url', id: 'link', placeholder: 'https://', oninput: e => { S.link = e.target.value; showAts(); } });
  link.value = S.link; showAts();
  app.replaceChildren(h('section', { class: 'start' },
    h('h1', {}, 'See what hiring software reads in your resume'),
    h('p', { class: 'lead' }, 'Every problem comes with proof from your own file. Nothing is uploaded: the check runs on this computer, free, as often as you like.'),
    error && h('p', { class: 'error', role: 'alert', style: { marginBottom: '20px' } }, error),
    h('div', { class: 'inputs' },
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Your resume'), S.pasted ? paste : drop),
      h('div', { class: 'field' }, h('label', { for: 'job' }, 'Job description (optional)'), job)),
    h('div', { class: 'go' }, h('button', { class: 'btn main big', onclick: run }, 'Check my resume')),
    h('div', { class: 'under', style: { marginTop: '34px' } }, h('div', { class: 'field' }, h('label', { for: 'link' }, 'Job link (optional): which hiring system is it?'), link, atsBox), h('div', {}))));
}
function atsCard(link) {
  const a = detectAts(link ?? '');
  if (!a) return null;
  return h('div', { class: 'ats' }, a.name && h('b', {}, `This employer uses ${a.name}`), a.facts?.length ? h('ul', {}, a.facts.map(f => h('li', {}, f))) : null, a.note && h('p', {}, a.note), a.source && h('a', { href: a.source, target: '_blank', rel: 'noopener' }, `Source: ${a.name} help page`));
}

async function run() {
  if (!S.file && S.pasted.trim().length < 80) return renderStart(S.pasted ? 'That text is too short to be a resume.' : 'Choose a resume file first.');
  app.replaceChildren(h('div', { class: 'busy' }, h('p', {}, 'Reading your resume…')));
  try {
    S.doc = S.file ? await open(S.file) : readText(S.pasted);
    Object.assign(S, { dismissed: new Set(), edit: null, other: null, view: S.doc.pages.length ? 'page' : S.doc.kind === 'text' ? 'best' : 'stream', tab: 'fix', title: '', ignore: new Set(), alts: new Map() });
    score(true);
    render();
    say(`Done. Overall score ${S.report.overall} out of 100.`);
    scrollTo(0, 0);
  } catch (e) { renderStart(e.message); }
}
function score(log) {
  const opts = { file: S.file, job: S.job, jobTitle: S.title || undefined, ignore: S.ignore, dismissed: S.dismissed };
  S.base = checkResume(S.doc, opts);
  S.report = S.base;
  if (S.edit !== null) {
    // Edited text changes the writing and job scores. The layout score belongs to the file.
    const r = checkResume(readText(S.edit), opts);
    S.report = { ...r, read: S.base.read, readers: S.base.readers, overall: overallScore(S.base.read.score, r.match?.score ?? null, r.write.score), findings: [...S.base.findings.filter(f => f.area === 'read'), ...r.findings.filter(f => f.area === 'write' && f.id !== 'pages')], passed: [...S.base.read.passed, ...r.write.passed], fatal: S.base.fatal };
  }
  if (log) {
    const list = store.get('rc.history', []);
    list.unshift({ at: Date.now(), file: S.file?.name ?? 'Pasted text', job: S.report.match?.job.title ?? '', overall: S.report.overall, read: S.report.read.score, match: S.report.match?.score ?? null, write: S.report.write.score });
    store.set('rc.history', list.slice(0, 60));
  }
}

// --- Result ------------------------------------------------------------------------------------
const active = () => S.report.findings.filter(f => !S.dismissed.has(f.id));
function verdict() {
  const r = S.report, fixes = active().filter(f => f.level === 'fix');
  if (r.fatal) return 'Hiring software cannot read this file. Fix this before you apply anywhere.';
  const layout = fixes.filter(f => f.area === 'read').length;
  if (layout) return `Software misreads part of this file. Start with ${layout === 1 ? 'the problem' : `the ${layout} problems`} at the top of the list.`;
  if (r.match?.score != null && r.match.score < 60) return 'Software reads your file well, but it does not show much of what this job asks for.';
  if (fixes.length) return 'Software reads your file well. The wording is what to work on.';
  return 'Software reads your file well and nothing serious is wrong.';
}
function meter(label, value, note) {
  return h('div', { class: 'meter' }, h('div', { class: 'top' }, h('span', {}, label), h('span', { class: tone(value) }, value === null ? '–' : String(value))), h('div', { class: 'track ' + tone(value) }, h('i', { style: { width: (value ?? 0) + '%' } })), h('span', { class: 'small dim' }, note));
}
function render() {
  const r = S.report;
  $('#actions').hidden = false;
  $('#actions').replaceChildren(
    !r.fatal && h('button', { class: 'btn', onclick: downloadClean }, 'Clean copy (Word)') || '',
    h('button', { class: 'btn', onclick: () => { S.tab = 'fix'; renderPanel(); print(); } }, 'Print report'),
    h('button', { class: 'btn', onclick: howItWorks }, 'How scoring works'),
    h('button', { class: 'btn main', onclick: () => renderStart() }, 'Check another'));
  app.replaceChildren(h('div', { class: 'result' }, h('div', { id: 'summary' }), h('div', { class: 'split' }, h('section', { class: 'view', id: 'view', 'aria-label': 'Your resume' }), h('section', { class: 'panel', id: 'panel', 'aria-label': 'Report' }))));
  renderSummary(); renderView(); renderPanel();
}
function renderSummary() {
  const r = S.report, m = r.match;
  $('#summary').replaceChildren(h('div', { class: 'summary' },
    h('div', { class: 'total' }, h('b', { class: tone(r.overall), 'aria-label': `Overall ${r.overall} out of 100` }, String(r.overall)), h('p', {}, verdict())),
    h('div', { class: 'meters' },
      meter('Readable', r.read.score, 'Can software read the file?'),
      meter('Job match', m ? m.score : null, m ? (m.score === null ? 'The advert names too few skills to score' : `${m.label} match`) : 'Add a job description'),
      meter('Writing', r.write.score, r.write.score === null ? 'Too few bullet points to score' : 'Common faults only, not talent'))));
}

function renderView() {
  const el = $('#view'), doc = S.doc, modes = [];
  if (doc.pages.length) modes.push(['page', 'You see']);
  for (const x of S.base.readers) modes.push([x.key, `Software: ${x.name.toLowerCase()}`]);
  if (doc.kind === 'text') modes.push(['best', 'Text']);
  if (!S.base.fatal) modes.push(['edit', S.edit !== null ? 'Edited text' : 'Edit and re-score']);
  const bar = h('div', { class: 'seg noprint' }, modes.map(([k, name]) => h('button', { class: k === 'page' || k === 'edit' ? '' : 'mach', 'aria-pressed': String(S.view === k), onclick: () => { S.view = k; renderView(); } }, name)));
  let body;
  if (S.view === 'page') {
    const gutter = !S.dismissed.has('columns');
    body = h('div', { class: 'frame', tabindex: '0' }, doc.pages.map(p => {
      p.canvas.setAttribute('role', 'img'); p.canvas.setAttribute('aria-label', `Page ${p.n}`);
      const pct = (v, of) => `${(v / of) * 100}%`;
      const ghosts = S.base.findings.some(f => f.id === 'hidden') ? p.items.filter(i => i.invisible && i.str.trim() && i.y > 0 && i.x < p.w) : [];
      return h('div', { class: 'page' }, p.canvas,
        gutter && doc.columns.filter(c => c.page === p.n).map(c => h('div', { class: 'mark gutter', style: { left: pct(c.x, p.w), top: pct(p.h - c.yTop - 12, p.h), height: pct(c.yTop - c.yBottom + 16, p.h) } }, h('span', {}, 'Two columns'))),
        ghosts.map((i, n) => h('div', { class: 'mark ghost', style: { left: pct(i.x, p.w), top: pct(p.h - i.y - i.size, p.h), width: pct(i.w, p.w), height: pct(i.size * 1.3, p.h) } }, n === 0 && h('span', { style: { top: '-20px', left: '0' } }, 'Hidden text'))));
    }));
  } else if (S.view === 'edit') {
    let timer;
    const undo = h('button', { class: 'link', hidden: S.edit === null, onclick: () => { S.edit = null; S.view = doc.pages.length ? 'page' : 'best'; score(); render(); } }, 'Undo all edits');
    const area = h('textarea', { 'aria-label': 'Edit resume text', spellcheck: 'true', oninput: e => { clearTimeout(timer); timer = setTimeout(() => { S.edit = e.target.value; undo.hidden = false; score(); renderSummary(); renderPanel(); }, 350); } });
    area.value = S.edit ?? S.doc.readers.best.map(l => l.text.replace(/\t/g, '    ')).join('\n');
    body = h('div', { class: 'editor' }, h('p', { class: 'small dim', style: { marginBottom: '8px' } }, 'Change the wording and watch the writing and job scores move. Your file is not changed.'), area,
      undo);
  } else {
    const reader = S.base.readers.find(x => x.key === S.view);
    const lines = (reader?.lines ?? S.doc.readers.best).map(l => l.text);
    const mixed = new Set(S.view === 'across' && doc.columns.length ? lines.filter(l => l.includes('\t') && l.split('\t').every(p => p.length > 3)) : []);
    const odd = /[\uE000-\uF8FF\uFFFD]/g;
    body = h('div', { class: 'frame', tabindex: '0' }, h('div', { class: 'machine' }, reader && h('p', {}, h('b', {}, `${reader.how}. `), reader.score >= 0.995 ? 'Every field survives.' : `${Math.round(reader.score * 100)}% of your details survive.`),
      h('pre', {}, lines.flatMap(l => [mixed.has(l) ? h('mark', {}, l.replace(/\t/g, '   ')) : l.replace(/\t/g, '    ').replace(odd, '□'), '\n']))));
  }
  el.replaceChildren(bar, body);
}

const TABS = () => [['fix', `To fix (${active().filter(f => f.level !== 'tip').length})`], ['fields', 'What was read'], ['match', 'Job match'], ['bullets', 'Bullets'], ['compare', 'Compare'], ['history', 'History']];
function renderPanel() {
  const el = $('#panel');
  const tabs = h('div', { class: 'tabs', role: 'tablist', onkeydown: e => {
    const keys = TABS().map(t => t[0]), i = keys.indexOf(S.tab) + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
    if (/^Arrow(?:Left|Right)$/.test(e.key) && keys[i]) { S.tab = keys[i]; renderPanel(); $('#panel [aria-selected=true]').focus(); }
  } }, TABS().map(([k, name]) => h('button', { role: 'tab', 'aria-selected': String(S.tab === k), tabindex: S.tab === k ? '0' : '-1', onclick: () => { S.tab = k; renderPanel(); } }, name)));
  const body = { fix: tabFix, fields: tabFields, match: tabMatch, bullets: tabBullets, compare: tabCompare, history: () => historyTable() }[S.tab]();
  el.replaceChildren(tabs, h('div', { role: 'tabpanel' }, body));
}
function refresh() { score(); renderSummary(); renderPanel(); }

function finding(f) {
  const off = S.dismissed.has(f.id);
  return h('article', { class: 'find' },
    h('h3', {}, f.title, h('span', { class: 'pts' + (f.cost && !off ? ' cost' : '') }, f.area === 'read' && f.cost ? `−${f.cost} readable` : f.certainty === 'possible' ? 'No points lost' : f.area === 'write' ? 'Writing' : '')),
    h('p', { class: 'dim' }, f.why),
    f.evidence?.length ? h('ul', { class: 'ev' }, f.evidence.map(e => h('li', {}, e))) : null,
    f.how && h('p', { class: 'how' }, f.how),
    h('button', { class: 'link small', onclick: () => { off ? S.dismissed.delete(f.id) : S.dismissed.add(f.id); refresh(); if (f.id === 'columns') renderView(); } }, off ? 'Put it back' : 'This is wrong, ignore it'));
}
function tabFix() {
  const list = active(), group = l => list.filter(f => f.level === l);
  const part = (title, items, note) => items.length ? [h('h2', {}, title), note && h('p', { class: 'dim small' }, note), ...items.map(finding)] : [];
  const gone = S.report.findings.filter(f => S.dismissed.has(f.id));
  return h('div', {},
    !group('fix').length && !group('improve').length && h('p', { class: 'box' }, 'Nothing to fix. The notes below are optional.'),
    part('Fix first', group('fix')), part('Worth improving', group('improve')),
    part('Check yourself', group('tip'), 'We are not certain about these, or they are a matter of taste. They never lower your score.'),
    h('details', { open: !list.length }, h('summary', {}, `${S.report.passed.length} checks passed`), h('ul', { class: 'ok' }, S.report.passed.map(p => h('li', {}, h('b', {}, p.title), h('span', { class: 'dim' }, p.detail))))),
    gone.length ? h('details', {}, h('summary', {}, `${gone.length} ignored by you`), gone.map(finding)) : null);
}

function tabFields() {
  const r = S.base.resume;
  if (S.base.fatal) return h('p', { class: 'box' }, 'Nothing could be read from this file.');
  const rows = [['Name', r.name], ['Email', r.email], ['Phone', r.phone], ['Location', r.location], ['Links', r.urls.join(', ')], ['Sections', r.sections.filter(s => s.title).map(s => s.title).join(', ')]];
  const tell = (x, f) => (x.ok ? h('span', { class: 'yes' }, 'Yes') : f.part !== undefined ? h('span', { class: 'half' }, f.got) : h('span', { class: 'no' }, f.got ? `Reads: ${f.got.slice(0, 60)}` : 'Lost'));
  return h('div', {}, h('h2', {}, 'What an application form would be filled with'),
    h('p', { class: 'dim small' }, 'Compare this with your resume. If something is wrong here, check that field when you apply.'),
    h('table', {}, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v || h('span', { class: 'dim' }, 'Not found')))))),
    h('h2', {}, 'Jobs'),
    r.jobs.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Title', 'Employer', 'Dates', 'Bullets'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, r.jobs.map(j => h('tr', {}, h('td', {}, j.title ?? '–'), h('td', {}, j.company ?? '–'), h('td', {}, j.text), h('td', { class: 'num' }, String(j.bullets.length))))))) : h('p', { class: 'dim' }, 'No jobs with dates were found.'),
    h('h2', {}, 'Education'),
    r.education.length ? h('ul', {}, r.education.map(e => h('li', { style: { padding: '6px 0' } }, [e.degree, e.school !== e.degree && e.school, e.year, e.gpa].filter(Boolean).join(' · ')))) : h('p', { class: 'dim' }, 'None found.'),
    S.base.readers.length ? [h('h2', {}, 'Does each detail survive a simple reader?'),
      h('p', { class: 'dim small' }, 'Real systems differ, so your file is read two basic ways. "Yes" means the detail comes out the same.'),
      h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Detail'), S.base.readers.map(x => h('th', { scope: 'col' }, x.name)))),
        h('tbody', {}, S.base.readers[0].rows.map((row, i) => h('tr', {}, h('th', { scope: 'row' }, row.label), S.base.readers.map(x => h('td', {}, tell(x.rows[i], x.rows[i]))))))))] : null);
}

function tabMatch() {
  const m = S.report.match;
  const jobBox = () => { const t = h('textarea', { rows: 7, 'aria-label': 'Job description', placeholder: 'Paste the whole advert here' }); t.value = S.job; return h('div', { class: 'noprint' }, t, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn main', onclick: () => { S.job = t.value; S.title = ''; S.ignore = new Set(); refresh(); } }, 'Compare with this job'))); };
  if (S.base.fatal) return h('p', { class: 'box' }, 'The file has no readable text to compare.');
  if (!m) return h('div', {}, h('h2', {}, 'Add a job description'), h('p', { class: 'dim', style: { marginBottom: '10px' } }, 'You will see which of its requirements your resume shows, and which are missing.'), jobBox(), searchBox());
  const where = { required: 'Required', duties: 'In the duties', preferred: 'Nice to have' }, order = { missing: 0, implied: 1, have: 2 }, zone = { required: 0, duties: 1, preferred: 2 };
  const state = a => a.state === 'have' ? h('span', { class: 'yes' }, 'Found') : a.state === 'implied' ? h('span', { class: 'half' }, 'Related') : h('span', { class: 'no' }, 'Missing');
  const note = a => a.options ? (a.met ? `Any one is enough. You have ${a.options.filter(o => o.state === 'have').map(o => o.name).join(', ')}` : 'Any one of these is enough') : a.state === 'implied' ? `You list ${a.via}, which includes this. A keyword search would still miss it, so write the word` : a.state === 'have' ? [a.wording && `The advert says "${a.word}", you wrote "${a.wording}". Use their word too`, !a.proven && 'Only in your skills list. Show it in a job or project'].filter(Boolean).join('. ') : '';
  const rows = [...m.skills, ...m.groups].sort((a, b) => order[a.state] - order[b.state] || zone[a.zone] - zone[b.zone] || b.weight - a.weight);
  const title = h('input', { type: 'text', 'aria-label': 'Job title', onchange: e => { S.title = e.target.value.trim(); refresh(); } });
  title.value = m.job.title;
  return h('div', {},
    h('h2', {}, m.score === null ? 'This advert names too few skills to score' : `${m.label} match, ${m.score} out of 100`),
    h('p', { class: 'dim small' }, m.score === null ? 'Workday also refuses to score when there is too little to compare. Paste the full requirements.' : 'Only add a skill if you really have it. A recruiter will ask about it.'),
    h('div', { class: 'bars' }, Object.values(m.parts).map(p => h('div', {}, h('span', {}, p.label), h('div', { class: 'track ' + tone(p.score * 100) }, h('i', { style: { width: p.score * 100 + '%' } })), h('b', {}, `${Math.round(p.score * 100)}%`), h('small', {}, p.note)))),
    h('label', { class: 'small dim noprint', style: { display: 'block', margin: '12px 0' } }, 'Job title, correct it if needed', title),
    rows.length ? [h('h2', {}, 'Skills this job asks for'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Skill', 'In your resume', 'Importance', 'Note', ''].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map(a => h('tr', {}, h('th', { scope: 'row' }, a.options ? a.options.map(o => o.name).join(' or ') : a.name), h('td', {}, state(a)), h('td', {}, where[a.zone]), h('td', { class: 'small dim' }, note(a)), h('td', {}, h('button', { class: 'link small', 'aria-label': `Remove ${a.name ?? a.names.join(' or ')} from the score`, onclick: () => { (a.names ?? [a.name]).forEach(n => S.ignore.add(n)); refresh(); } }, 'Remove')))))))] : null,
    S.ignore.size ? h('p', { class: 'small' }, `Removed: ${[...S.ignore].join(', ')}. `, h('button', { class: 'link small', onclick: () => { S.ignore = new Set(); refresh(); } }, 'Put them back')) : null,
    m.job.knockouts.length ? [h('h2', {}, 'Questions that can end an application'), h('p', { class: 'dim small' }, 'Employers do filter on these. Only you know the answers, so they are not scored.'), h('table', {}, h('tbody', {}, m.job.knockouts.map(k => h('tr', {}, h('th', { scope: 'row' }, k.label), h('td', {}, k.text)))))] : null,
    m.soft.length ? [h('h2', {}, 'Soft skills'), h('p', {}, m.soft.map((s, i) => [i ? ', ' : '', h('span', { class: s.state === 'have' ? 'yes' : 'dim' }, s.name + (s.state === 'have' ? ' ✓' : ''))])), h('p', { class: 'small dim' }, 'These count very little. Show them through results instead of listing them.')] : null,
    m.terms.length ? [h('h2', {}, 'Other names in the advert'), h('p', { class: 'dim small' }, 'Not in our skill list, so check if they matter. Select one to remove it.'), h('div', { class: 'row', style: { gap: '8px', marginTop: '8px' } }, m.terms.map(t => h('button', { class: 'btn small', onclick: () => { S.ignore.add(t.name); refresh(); } }, t.name + (t.state === 'have' ? ' ✓' : ' – missing'))))] : null,
    m.extra.length ? h('details', {}, h('summary', {}, `${m.extra.length} of your skills are not mentioned in the advert`), h('p', { class: 'dim' }, m.extra.join(', '))) : null,
    m.stuffed.length ? h('p', { class: 'box' }, `You repeat ${m.stuffed.map(s => `${s.name} ${s.count} times`).join(', ')}. Once or twice is enough.`) : null,
    S.link ? [h('h2', {}, 'Hiring system'), atsCard(S.link)] : null,
    searchBox(), h('details', { class: 'noprint' }, h('summary', {}, 'Change the job description'), jobBox()));
}
function searchBox() {
  const out = h('p', { 'aria-live': 'polite', style: { marginTop: '8px' } });
  const go = q => { S.query = q; if (!q.trim()) { out.textContent = ''; return; } const r = booleanSearch(q, S.report.resume.text); out.replaceChildren(h('b', { class: r.matched ? 'yes' : 'no' }, r.matched ? 'You would appear. ' : 'You would not appear. '), r.terms.map(t => `${t.word} ${t.hit ? '✓' : '✕'}`).join('   ')); };
  const input = h('input', { type: 'search', 'aria-label': 'Recruiter search', placeholder: 'java AND (spring OR kafka) NOT php', oninput: e => go(e.target.value) });
  input.value = S.query; go(S.query);
  return h('div', { class: 'noprint' }, h('h2', {}, 'Try a recruiter search'), h('p', { class: 'dim small', style: { marginBottom: '8px' } }, 'Recruiters find people by searching words. Type one and see if you come up.'), input, out);
}

function tabBullets() {
  const list = S.report.write.bullets ?? [];
  if (!list.length) return h('p', { class: 'box' }, 'No bullet points were found under your jobs or projects.');
  const tags = b => [!hasNumber(b) && 'No number', WEAK.some(w => w.test(b)) && 'Weak start', b.split(/\s+/).length > 38 && 'Too long'].filter(Boolean);
  const sorted = [...list].sort((a, b) => tags(b).length - tags(a).length);
  const ask = async (b, btn) => {
    if (!getKey()) return aiSettings();
    btn.disabled = true; btn.textContent = 'Writing…';
    try { S.alts.set(b, await rewriteBullet(b, S.report.match?.job.title)); } catch (e) { S.alts.set(b, { error: e.message }); }
    if (S.tab === 'bullets') renderPanel();
  };
  return h('div', {}, h('h2', {}, `${list.length} bullet points`),
    h('p', { class: 'dim small' }, 'Suggestions use your own free Gemini key and send only that one bullet to Google. Any version with a number you did not write is thrown away. ', h('button', { class: 'link small', onclick: aiSettings }, getKey() ? 'AI settings' : 'Add a key')),
    sorted.map(b => {
      const t = tags(b), alt = S.alts.get(b);
      return h('div', { class: 'bul' }, h('p', {}, b), h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', {}, t.length ? t.map(x => h('span', { class: 'tag' }, x)) : h('span', { class: 'tag good' }, 'Good')), h('button', { class: 'link small noprint', onclick: e => ask(b, e.target) }, alt ? 'Suggest again' : 'Suggest a rewrite')),
        alt?.error && h('p', { class: 'error small', role: 'alert', style: { marginTop: '8px' } }, alt.error),
        alt?.versions && h('ul', { class: 'alts' }, alt.versions.map(v => h('li', {}, h('span', {}, v), h('button', { class: 'link small', onclick: e => { navigator.clipboard.writeText(v).then(() => { e.target.textContent = 'Copied'; }); } }, 'Copy')))),
        alt?.blocked ? h('p', { class: 'small dim' }, `${alt.blocked} version${alt.blocked > 1 ? 's were' : ' was'} dropped for adding a number you did not write.`) : null);
    }));
}
function aiSettings() {
  const input = h('input', { type: 'password', id: 'key', autocomplete: 'off' });
  input.value = getKey();
  dialog.replaceChildren(h('h2', {}, 'AI suggestions'), h('p', {}, 'Optional. Create a free key in Google AI Studio and paste it here. It stays in this browser. When you ask for a rewrite, that bullet and the job title go to Google. On the free plan, Google may use them to improve its products.'),
    h('label', { for: 'key' }, 'Gemini API key'), input,
    h('div', { class: 'row', style: { marginTop: '16px' } }, h('button', { class: 'btn main', onclick: () => { setKey(input.value); dialog.close(); if (S.report) renderPanel(); } }, 'Save'), h('button', { class: 'btn', onclick: () => { setKey(''); dialog.close(); if (S.report) renderPanel(); } }, 'Remove key'), h('button', { class: 'btn', onclick: () => dialog.close() }, 'Cancel')));
  dialog.showModal();
}

function tabCompare() {
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt', class: 'sr', onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try { S.other = { name: f.name, report: checkResume(await open(f), { file: f, job: S.job, jobTitle: S.title || undefined, ignore: S.ignore }) }; } catch (err) { S.other = { error: err.message }; }
    renderPanel();
  } });
  const pick = h('div', { class: 'row noprint', style: { margin: '10px 0 18px' } }, input, h('button', { class: 'btn', onclick: () => input.click() }, S.other?.report ? 'Choose a different file' : 'Choose the second file'));
  const head = [h('h2', {}, 'Compare with another file'), h('p', { class: 'dim' }, 'Check an older version against a new one, or your resume against your LinkedIn profile saved as a PDF.'), pick];
  if (S.other?.error) return h('div', {}, head, h('p', { class: 'error' }, S.other.error));
  if (!S.other) return h('div', {}, head);
  const a = S.base, b = S.other.report, name = S.file?.name ?? 'This resume';
  const ids = r => new Map(r.findings.filter(f => f.level !== 'tip').map(f => [f.id, f.title]));
  const A = ids(a), B = ids(b), num = v => (v === null || v === undefined ? '–' : String(v));
  const key = s => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const differ = [];
  for (const j of a.resume.jobs) {
    const twin = b.resume.jobs.find(o => key(o.company) && key(o.company) === key(j.company));
    if (!twin) differ.push(`${j.company ?? j.title ?? j.text} is only in ${name}`);
    else { if (key(twin.title) !== key(j.title)) differ.push(`${j.company}: "${j.title}" here, "${twin.title}" in the other file`); const at = p => `${p.y}-${p.now ? 'now' : p.m}`; if (at(twin.start) !== at(j.start) || at(twin.end) !== at(j.end)) differ.push(`${j.company}: ${j.text} here, ${twin.text} in the other file`); }
  }
  for (const j of b.resume.jobs) if (!a.resume.jobs.some(o => key(o.company) && key(o.company) === key(j.company))) differ.push(`${j.company ?? j.title ?? j.text} is only in ${S.other.name}`);
  if (a.resume.email && b.resume.email && key(a.resume.email) !== key(b.resume.email)) differ.push(`Email: ${a.resume.email} here, ${b.resume.email} in the other file`);
  const only = (x, y) => [...x].filter(([id]) => !y.has(id)).map(([, t]) => t);
  const list = (title, items) => [h('h2', {}, title), items.length ? h('ul', { class: 'ev' }, items.map(t => h('li', {}, t))) : h('p', { class: 'dim' }, 'None')];
  return h('div', {}, head, h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['', name, S.other.name].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, [['Overall', a.overall, b.overall], ['Readable', a.read.score, b.read.score], ['Job match', a.match?.score, b.match?.score], ['Writing', a.write.score, b.write.score]].map(([k, x, y]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', { class: 'num ' + tone(x) }, num(x)), h('td', { class: 'num ' + tone(y) }, num(y))))))),
    list('Facts that do not agree', differ), list(`Problems only in ${name}`, only(A, B)), list(`Problems only in ${S.other.name}`, only(B, A)));
}

function historyTable() {
  const list = store.get('rc.history', []);
  if (!list.length) return h('p', { class: 'box' }, 'Your checks will be listed here. Only file names and scores are kept, in this browser.');
  const num = v => (v === null || v === undefined ? '–' : String(v));
  return h('div', {}, h('h2', {}, 'Earlier checks'), h('p', { class: 'dim small' }, 'Only names and scores are kept, in this browser.'),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['When', 'File', 'Job', 'Overall', 'Readable', 'Match', 'Writing'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, list.map(x => h('tr', {}, h('td', {}, new Date(x.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), h('td', {}, x.file), h('td', {}, x.job || '–'), [x.overall, x.read, x.match, x.write].map(v => h('td', { class: 'num ' + tone(v) }, num(v)))))))),
    h('button', { class: 'link', onclick: () => { store.set('rc.history', []); dialog.open ? renderHistory(true) : renderPanel(); } }, 'Clear history'));
}
function renderHistory() { dialog.replaceChildren(historyTable(), h('button', { class: 'btn', style: { marginTop: '14px' }, onclick: () => dialog.close() }, 'Close')); if (!dialog.open) dialog.showModal(); }

function downloadClean() {
  const r = S.report.resume, n = cleanBlocks(r).length;
  save(cleanDocx(r), `${(r.name ?? 'Resume').replace(/\s+/g, '_')}_clean.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  say(`Word file with ${n} lines saved.`);
  dialog.replaceChildren(h('h2', {}, 'Saved a one-column Word file'), h('p', {}, 'It holds the text we read, in plain formatting. Read it through before you send it: check the order, line breaks and links, then run it through this checker.'), h('button', { class: 'btn main', onclick: () => dialog.close() }, 'OK'));
  dialog.showModal();
}
function howItWorks() {
  dialog.replaceChildren(h('h2', {}, 'How scoring works'),
    h('p', {}, h('b', {}, 'No employer sees this score. '), 'There is no shared "ATS score". Each system is different, and in a 2025 survey of 25 US recruiters, 23 said theirs does not reject resumes by itself for format or content. A low score on any checker means "look at this", not "you will be rejected".'),
    h('p', {}, h('b', {}, 'Points are lost only for things measured in your file, '), 'and the proof is shown. Anything we are unsure of goes under "Check yourself" and costs nothing. If we are wrong, ignore it and the score updates.'),
    h('ul', {}, h('li', {}, h('b', {}, 'Readable: '), 'starts at 100. Your file is read in simple ways and each real fault takes points off.'),
      h('li', {}, h('b', {}, 'Job match: '), 'hard skills 60, job title 13, years 10, education 9, soft skills 4, other names 4. Parts the advert does not mention are left out. The order follows what Jobscan has published. The exact weights are ours.'),
      h('li', {}, h('b', {}, 'Writing: '), 'numbers, opening verbs, spelling, length, left-over template text, empty phrases and repetition.'),
      h('li', {}, h('b', {}, 'Overall: '), 'readable 35, job match 45, writing 20. Without a job: readable 60, writing 40. It is never more than 10 points above readable.')),
    h('p', { class: 'dim' }, 'It works best for English resumes. It cannot judge whether what you wrote is true, or good enough for the job.'),
    h('button', { class: 'btn main', onclick: () => dialog.close() }, 'Close'));
  dialog.showModal();
}
renderStart();
