// Every check returns evidence taken from the file. Rule: only something measured costs points.
// "possible" findings are shown for a human to judge and never lower the score.
import { findRange, parsePoint, monthsWorked, parseResume, BULLET_START, EMAIL, findPhone } from './parse.js';
import { unspace, headingType } from './headings.js';
import { findSkills } from './skills.js';
import { WEAK, CLICHES, MISSPELLED, CASING, PRESENT, STRONG } from './words.js';

const cut = (s, n = 150) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const PRIVATE_USE = /[\uE000-\uF8FF\uFFFD\u{F0000}-\u{FFFFD}]/u;
// Letters lost with "fi", "fl", "ff" glyphs: "speci c", "e cient".
const LOST_LIGATURE = /\b(?:e\s?cien(?:t|cy|tly)|speci\s(?:c|ed|cations?)|con\s?guration|con\sgured?|arti\scial|certi\s(?:ed|cations?|cates?)|o\sce|work\sows?|pro\sciency|pro\scient|veri\s(?:ed|cation)|noti\scations?|identi\sed|classi\scation|bene\sts?|signi\scant(?:ly)?|modi\sed|simpli\sed|quali\s(?:ed|cations?)|tra\sc|di\serent|of\sine|uni\sed|de\sned|re\sned)\b/gi;

/** Share of fields a given reader still gets right, compared with the column-aware reading. */
export function fieldSurvival(best, other) {
  const same = (a, b) => (a ?? '').toLowerCase().replace(/\W/g, '') === (b ?? '').toLowerCase().replace(/\W/g, '');
  const rows = [];
  const add = (label, want, got) => { if (want) rows.push({ label, want, got: got ?? null, ok: same(want, got) }); };
  add('Name', best.name, other.name);
  add('Email', best.email, other.email);
  add('Phone', best.phone, other.phone);
  for (const j of best.jobs) {
    const twin = other.jobs.find(o => same(o.text, j.text) && (same(o.title, j.title) || same(o.company, j.company))) ?? other.jobs.find(o => same(o.text, j.text));
    add(`Job: ${j.title ?? j.company ?? j.text}`, [j.title, j.company, j.text].filter(Boolean).join(', '), twin && [twin.title, twin.company, twin.text].filter(Boolean).join(', '));
  }
  for (const e of best.education) {
    const want = e.degree ?? e.school;
    const twin = other.education.find(o => same(o.degree ?? o.school, want));
    add('Education', want, twin && (twin.degree ?? twin.school));
  }
  // A bullet survives only if its words are still next to each other.
  const flat = other.text.replace(/\s+/g, ' ');
  const bullets = [...best.bullets.experience, ...best.bullets.projects];
  const whole = bullets.filter(b => { const w = b.split(/\s+/); const t = w.slice(0, 18).join(' '); return flat.includes(t); });
  if (bullets.length) rows.push({ label: 'Bullet points', want: plural(bullets.length, 'bullet'), got: `${whole.length} intact`, ok: whole.length >= bullets.length * 0.9, part: whole.length / bullets.length });
  const score = rows.length ? rows.reduce((n, r) => n + (r.part ?? +r.ok), 0) / rows.length : 0;
  return { rows, score };
}

export function readChecks(doc, resume, file) {
  const out = [], passed = [];
  const add = f => out.push({ area: 'read', certainty: 'measured', cost: 0, evidence: [], ...f, cost: f.certainty === 'possible' ? 0 : f.cost ?? 0 });
  const pass = (title, detail) => passed.push({ area: 'read', title, detail });
  const text = resume.text, words = text.split(/\s+/).filter(Boolean).length;
  const items = doc.pages.flatMap(p => p.items);

  if (doc.locked) { add({ id: 'locked', level: 'fix', title: 'The PDF is password protected', why: 'No hiring system can open a locked file.', how: 'Export a new copy without a password.', cost: 100 }); return { findings: out, passed, fatal: true }; }

  // --- Can any text be read at all?
  const bigImage = doc.pages.some(p => p.images.some(i => i.share > 0.6));
  const hiddenChars = items.filter(i => i.invisible).reduce((n, i) => n + i.str.trim().length, 0);
  const allChars = items.reduce((n, i) => n + i.str.trim().length, 0);
  const ocrLayer = bigImage && allChars > 200 && hiddenChars > allChars * 0.6;
  if (words < 40) {
    add({ id: 'no-text', level: 'fix', title: bigImage ? 'This is a scanned image, not text' : 'There is almost no readable text in this file', why: bigImage ? 'The page is one picture. Parsers see an empty document, and Greenhouse lists image uploads as a cause of failed parsing.' : 'The letters were probably saved as shapes, which some design tools do. You can see them but software cannot.', evidence: [`Readable words found: ${words}`], how: 'Export a PDF directly from Word, Google Docs or your resume tool. Test it by selecting text with the mouse: if you cannot select a word, an ATS cannot read it.', cost: 97 });
    return { findings: out, passed, fatal: true };
  }
  if (ocrLayer) add({ id: 'ocr', level: 'fix', title: 'This is a scan with hidden recognised text behind it', why: 'Parsers will read the recognised text, which often has wrong letters.', how: 'Export a fresh PDF from the original document.', cost: 25 });
  else pass('Text is real text', `${words} words can be selected and read`);

  // --- File
  const mb = (file?.size ?? 0) / 1048576;
  if (mb > 2.5) add({ id: 'size', level: 'fix', title: `The file is ${mb.toFixed(1)} MB`, why: 'Greenhouse cannot parse resumes over 2.5 MB, so your details would not be filled in.', how: 'Remove or compress pictures and export again.', cost: 20 });
  else if (file?.size) pass('File size', `${mb < 0.1 ? Math.round(file.size / 1024) + ' KB' : mb.toFixed(1) + ' MB'}, under the 2.5 MB Greenhouse limit`);

  // --- Columns, judged by what actually happens to the text
  if (doc.columns.length) {
    const bad = doc.columns.filter(c => c.streamBroken);
    const sample = doc.columns.map(c => c.example).filter(Boolean);
    if (bad.length) add({ id: 'columns', level: 'fix', title: 'Columns get mixed together when the file is read', why: 'Both simple ways of reading this file jump between the two columns, so sentences from one land inside the other.', evidence: sample.slice(0, 2).map(s => `Read as: ${cut(s)}`), how: 'Move everything into one column. The "Clean copy" button at the top makes a one-column Word file from your text.', cost: 35, page: doc.columns[0].page });
    else {
      const merged = doc.columns.some(c => c.mergedRows >= 3);
      add({ id: 'columns', level: 'improve', title: 'Two columns: safe in some systems, mixed up in others', why: merged ? 'Your file stores the columns in the right order, so many parsers read it well. Parsers that read straight across the page will join the two sides.' : 'Your file stores the columns in the right order and the rows rarely line up, so the risk is small.', evidence: merged ? sample.slice(0, 2).map(s => `Read straight across: ${cut(s)}`) : [], how: 'One column is the safe choice if you do not know which system the employer uses.', cost: merged ? 12 : 5, page: doc.columns[0].page });
    }
  } else if (doc.kind === 'pdf') pass('Layout', 'One column. Right-aligned dates are fine');

  // --- Word files
  if (doc.docx) {
    const d = doc.docx;
    const edge = `${d.header}\n${d.footer}`;
    const lost = [['name', resume.name], ['email', edge.match(EMAIL)?.[0]], ['phone number', findPhone(edge)]].filter(([k, v]) => v && edge.includes(v) && !d.bodyText.includes(v));
    if (lost.length) add({ id: 'docx-header', level: 'fix', title: `Your ${lost.map(l => l[0]).join(' and ')} ${lost.length > 1 ? 'are' : 'is'} only in the page header or footer`, why: 'Many parsers skip headers and footers. Greenhouse names this as a cause of failed parsing.', evidence: lost.map(l => l[1]), how: 'Cut these lines from the header and paste them at the top of the page itself.', cost: 15 + 10 * lost.length });
    else if (edge.trim()) pass('Page header and footer', 'Nothing important is only in them');
    const boxed = d.boxText.trim();
    const onlyBoxed = boxed && boxed.split('\n').filter(l => l.trim() && !d.bodyText.includes(l.trim()));
    if (onlyBoxed?.length) add({ id: 'textbox', level: 'fix', title: 'Some text is inside text boxes', why: 'Text boxes float outside the main text, so simple parsers skip them completely.', evidence: onlyBoxed.slice(0, 3).map(t => cut(t, 90)), how: 'Copy the text out of the boxes into normal paragraphs.', cost: Math.min(35, 10 + onlyBoxed.length * 3) });
    if (d.layoutTable) add({ id: 'table', level: 'fix', title: 'The page is laid out with a table', why: 'Parsers that read table rows straight across will join text from different cells.', evidence: d.layoutExample ? [`Read as: ${cut(d.layoutExample)}`] : [], how: 'Remove the table and keep the text in one column.', cost: 20 });
    else if (d.tables) add({ id: 'table-small', level: 'tip', certainty: 'possible', title: `${plural(d.tables, 'small table')} found`, why: 'Your tables read correctly row by row, so this is probably fine. Greenhouse still lists tables among things that can break parsing.', how: 'Only change this if an application form fills in wrongly.' });
    if (d.columns > 1) add({ id: 'docx-columns', level: 'tip', certainty: 'possible', title: 'This Word file uses page columns', why: 'Word stores column text in the right order, so most parsers read it correctly.', how: 'If you export it as a PDF, check the PDF here too.' });
  }

  // --- Contact details
  if (!resume.email) {
    const img = /@/.test(text);
    add({ id: 'email', level: 'fix', title: 'No email address found', why: img ? 'There is an @ sign, but the address around it is broken.' : 'Parsers fill the email field from the text. Without it a recruiter may not be able to reply.', evidence: img ? [cut(text.split('\n').find(l => l.includes('@')) ?? '')] : [], how: 'Write your email as plain text near the top.', cost: 25 });
  } else pass('Email', resume.email);
  if (!resume.phone) add({ id: 'phone', level: 'fix', title: 'No phone number found', why: 'Parsers look for 10 or more digits together.', how: 'Write your phone number as plain text near the top, with the country code.', cost: 12 });
  else pass('Phone', resume.phone);
  if (!resume.name) add({ id: 'name', level: 'improve', certainty: 'possible', title: 'We could not tell which line is your name', why: 'A parser may also miss it, or use a different line.', how: 'Put your full name alone on the first line, in the largest text.' });
  else pass('Name', resume.name);

  const mailto = doc.links.map(l => l.match(/^mailto:([^?]+)/i)?.[1]).filter(Boolean).map(s => decodeURIComponent(s).trim().toLowerCase());
  if (resume.email && mailto.length && !mailto.includes(resume.email.toLowerCase())) add({ id: 'email-differs', level: 'fix', title: 'The email you show and the email you link are different', why: 'Either an icon got stuck to the address when the text was read, or the link is out of date.', evidence: [`Text reads: ${resume.email}`, `Link opens: ${mailto[0]}`], how: 'Make both the same. If an icon sits directly before the address, remove it.', cost: 15 });
  if (resume.email) {
    const at = doc.readers.best.findIndex(l => l.text.includes(resume.email));
    const firstSection = doc.readers.best.findIndex(l => ['experience', 'education', 'projects'].includes(headingType(l.text)));
    if (firstSection >= 0 && at > firstSection && !doc.columns.length) add({ id: 'contact-low', level: 'improve', title: 'Your contact details are not at the top', why: 'Textkernel, whose parser is built into many hiring systems, reports this as a major issue.', how: 'Move email and phone directly under your name.', cost: 8 });
  }

  // --- Characters
  const glyphLines = doc.readers.stream.filter(l => PRIVATE_USE.test(l.text) && !new RegExp(`^${PRIVATE_USE.source}\\s`, 'u').test(l.text) || (PRIVATE_USE.test(l.text) && /@|\d{5}/.test(l.text)));
  const glyphs = (text.match(new RegExp(PRIVATE_USE.source, 'gu')) ?? []).length;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (glyphs > letters * 0.05 && glyphs > 30) add({ id: 'garbled', level: 'fix', title: 'Many letters come out as unknown symbols', why: 'The font in this PDF does not say which letter each shape is. It looks right to you but reads as nonsense.', evidence: [cut(doc.readers.best.find(l => PRIVATE_USE.test(l.text))?.text ?? '')], how: 'Change the font to a common one such as Arial, Calibri or Georgia and export again.', cost: 60 });
  else if (glyphLines.length) add({ id: 'icons', level: 'improve', title: 'Icons turn into unknown symbols in your text', why: 'The icons next to your contact details are read as meaningless characters. Your details are still found, so this is a small problem.', evidence: glyphLines.slice(0, 2).map(l => cut(l.text.replace(new RegExp(PRIVATE_USE.source, 'gu'), '□'), 100)), how: 'Replace icons with plain words such as "Email:" or remove them.', cost: 4 });
  else pass('Characters', 'No unknown symbols from icons or fonts');

  const broken = [...new Set(text.match(LOST_LIGATURE) ?? [])];
  if (broken.length) add({ id: 'ligature', level: 'fix', title: 'Some letters disappear when the file is read', why: 'Joined letters such as "fi" and "ff" are lost, so those words cannot be found in a search.', evidence: broken.slice(0, 6), how: 'Turn off ligatures in your editor, or change the font and export again.', cost: Math.min(25, 8 + broken.length * 3) });

  const spacedLines = doc.readers.stream.filter(l => unspace(l.text) !== l.text && /[A-Za-z]/.test(l.text) && l.text.replace(/\s/g, '').length >= 5);
  if (spacedLines.length) add({ id: 'spaced', level: 'fix', title: 'Some words are read with a space between every letter', why: 'Greenhouse lists this as a cause of failed parsing. A spaced heading is not recognised as a heading.', evidence: spacedLines.slice(0, 4).map(l => cut(l.text, 70)), how: 'Set letter spacing to normal in those lines.', cost: Math.min(25, 8 + spacedLines.length * 4) });

  // --- Hidden or tiny text
  const hidden = ocrLayer ? '' : doc.docx ? doc.docx.hidden : items.filter(i => i.invisible).map(i => i.str.trim()).filter(Boolean).join(' ');
  if (hidden.replace(/\W/g, '').length >= 12) add({ id: 'hidden', level: 'fix', title: 'There is text a person cannot see', why: 'Software reads it and shows it to the recruiter, who may treat it as keyword stuffing and reject you.', evidence: [cut(hidden)], how: 'Delete the hidden text.', cost: 30 });
  else if (doc.kind !== 'text') pass('Hidden text', 'None found');
  const tiny = items.filter(i => i.size < 5 && i.str.trim().length > 2 && !i.invisible).map(i => i.str);
  if (tiny.join('').length > 30) add({ id: 'tiny', level: 'fix', title: 'Some text is too small to read', why: 'Text under 5 points is invisible in practice and looks like keyword stuffing.', evidence: [cut(tiny.join(' '))], how: 'Delete it or make it at least 9 points.', cost: 15 });

  // --- Sections
  const has = t => resume.has(t);
  if (!has('experience')) {
    if (has('projects') || has('activities')) add({ id: 'no-experience', level: 'improve', certainty: 'possible', title: 'No experience section', why: 'This is normal for students and new graduates, and your projects are read instead. Parsers will leave the job history empty.', how: 'If you have done an internship, training or freelance work, list it under a heading called "Experience".' });
    else add({ id: 'no-experience', level: 'fix', title: 'No experience section was recognised', why: 'Textkernel and RChilli both treat a missing work history as their most serious level of problem.', how: 'Use the plain heading "Experience" or "Work Experience" on its own line.', cost: 25 });
  } else pass('Experience section', resume.sections.find(s => s.type === 'experience').title);
  if (!has('education')) add({ id: 'no-education', level: 'improve', title: 'No education section was recognised', why: 'Parsers leave the education field empty, and some employers filter on it.', how: 'Add a heading called "Education" with your degree, school and year.', cost: 12 });
  else pass('Education section', resume.sections.find(s => s.type === 'education').title);
  if (!has('skills')) add({ id: 'no-skills', level: 'improve', certainty: 'possible', title: 'No skills section', why: 'Skills are still found inside your bullets, so this is optional. A short list makes them easier to find.', how: 'Add a heading called "Skills".' });
  else pass('Skills section', resume.sections.find(s => s.type === 'skills').title);
  if (resume.unusual.length) add({ id: 'headings', level: 'improve', certainty: 'possible', title: 'Some headings may not be recognised', why: 'Parsers match headings against a list of common names. These are not on ours.', evidence: resume.unusual.slice(0, 5), how: 'If one of these holds jobs, education or skills, rename it to the plain word. Otherwise leave it.' });

  // --- Dates
  if (has('experience') && resume.expLines.length > 2) {
    if (!resume.jobs.length) add({ id: 'no-dates', level: 'fix', title: 'Your jobs have no dates that can be read', why: 'Without dates a system cannot work out your years of experience. Textkernel puts this in its most serious group.', evidence: resume.expLines.slice(0, 2).map(l => cut(l.text, 90)), how: 'Add dates to each job, for example "Aug 2022 – Present".', cost: 20 });
    else pass('Job dates', resume.jobs.map(j => j.text).slice(0, 4).join(', '));
    const split = resume.expLines.filter((l, i, a) => /(?:19|20)\d\d\s*[-–—]$/.test(l.text) && a[i + 1] && /^(?:present|\w{3,9}\.?\s+(?:19|20)\d\d|(?:19|20)\d\d)/i.test(a[i + 1].text));
    if (split.length) add({ id: 'split-dates', level: 'fix', title: 'Date ranges are split over two lines', why: 'Textkernel lists dates written this way in its most serious group, because the start and end are no longer connected.', evidence: split.slice(0, 3).map(l => l.text), how: 'Keep each range on one line.', cost: 12 });
    const backwards = resume.jobs.filter(j => j.start.y * 12 + (j.start.m ?? 0) > j.end.y * 12 + (j.end.m ?? 11));
    if (backwards.length) add({ id: 'backwards', level: 'fix', title: 'A job ends before it starts', why: 'This makes your experience calculate wrongly.', evidence: backwards.map(j => j.text), how: 'Correct the dates.', cost: 10 });
    const styles = new Map();
    for (const j of resume.jobs) for (const p of [j.start, j.end]) if (!p.now) { const k = p.style === 'Month YYYY' ? 'Mon YYYY' : p.style; styles.set(k, j.text); }
    styles.delete('Season YYYY');
    if (styles.size > 1) add({ id: 'date-mix', level: 'improve', title: 'Your job dates use different formats', why: 'Each format can be read, but months are missing from some, so gaps are estimated.', evidence: [...styles.values()], how: 'Use one format everywhere, for example "Aug 2022 – Present".', cost: 4 });
    else if (styles.size) pass('Date format', `Consistent${styles.has('YYYY') ? '. Years alone are readable' : ''}`);
  }

  // --- Links
  const hiddenLinks = doc.links.filter(l => /linkedin\.com\/in|github\.com\/[\w-]+\/?$/i.test(l) && !text.toLowerCase().includes(l.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '')));
  if (hiddenLinks.length) add({ id: 'links', level: 'tip', certainty: 'possible', title: 'Profile addresses are only behind links', why: 'The text says "LinkedIn" or "GitHub" but not the address. Parsers that keep only text lose the link. A person opening the PDF can still click it.', evidence: [...new Set(hiddenLinks)].slice(0, 3), how: 'Write the short address, such as linkedin.com/in/yourname, if you have room.' });
  const badLinks = doc.links.filter(l => /^https?:\/\/(?:localhost|127\.|example\.com)|yourname|your-?username|your-?profile/i.test(l) || !/^(?:https?:|mailto:|tel:|#)/i.test(l));
  if (badLinks.length) add({ id: 'bad-links', level: 'fix', title: 'A link goes nowhere', why: 'This address cannot be opened by anyone else.', evidence: [...new Set(badLinks)].slice(0, 3), how: 'Correct the link.', cost: 5 });

  // --- Personal data and pictures
  const photo = doc.pages[0]?.images.find(i => i.share > 0.008 && i.share < 0.15 && i.w / i.h > 0.6 && i.w / i.h < 1.5 && i.y > doc.pages[0].h * 0.55);
  if (photo) add({ id: 'photo', level: 'tip', certainty: 'possible', title: 'There may be a photo of you', why: 'Parsers ignore pictures. Employers in the US, UK and Canada usually prefer no photo, to avoid bias.', how: 'Remove it unless photos are normal where you are applying.' });
  const personal = [['date of birth', /\b(?:date of birth|d\.?o\.?b\.?)\b\s*[:\-]?/i], ['marital status', /\bmarital status\b|\b(?:un)?married\b/i], ["parent's name", /\b(?:father|mother)['’]?s?\s+name\b/i], ['religion or caste', /\b(?:religion|caste)\s*[:\-]/i], ['gender', /\b(?:gender|sex)\s*[:\-]\s*(?:male|female|m\b|f\b)/i], ['ID number', /\b(?:aadha?ar|passport (?:no|number)|pan (?:no|card|number)|social security|ssn)\b/i], ['age', /\bage\s*[:\-]\s*\d{2}\b/i]].filter(([, re]) => re.test(text)).map(([n]) => n);
  if (personal.length) add({ id: 'personal', level: 'improve', title: `Remove personal details: ${personal.join(', ')}`, why: 'They do not help you get selected, can cause bias, and put your identity at risk when the file is shared.', how: 'Delete these lines.', cost: 4 });
  else pass('Personal details', 'No birth date, ID number or similar');
  if (file?.name && /^(?:resume|cv|document|untitled|new|final|my ?resume|download|scan)[\s\d_()-]*(?:final|new|copy|v?\d+)?[\s\d_()-]*\.\w+$/i.test(file.name)) add({ id: 'filename', level: 'tip', certainty: 'possible', title: 'The file name does not say whose resume it is', why: 'Recruiters save many files called "resume".', evidence: [file.name], how: `Rename it to ${resume.name ? resume.name.replace(/\s+/g, '_') : 'Your_Name'}_Resume.${file.name.split('.').pop()}.` });
  return { findings: out, passed, words };
}

// --- Writing -------------------------------------------------------------------------------
const NUMBER_WORDS = /\b(?:doubled|tripled|quadrupled|halved|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|fifty|hundreds?|thousands?|millions?|dozens?|half|quarter|zero|first place|1st|2nd|3rd)\b/i;
/** True when a bullet has a real figure, not just a version number, year or product name. */
export function hasNumber(t) {
  const s = t.replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:OAuth|HTTP\/?|HTML|CSS|ES|Java|Python|Node(?:\.js)?|React|Angular|Vue|Spring Boot|\.NET|C\+\+|TLS|SSL|IPv|Web|Windows|iOS|Android|Ubuntu|RHEL|PHP|Log4j|Neo4j|D3|S|EC|K|GPT-?|Gemini|Llama|Claude|Office|SOC|ISO|RAID|USB|Phase|Version|v|Level|Tier|Grade|Class|Section|H|MP|Auth|ICD-|Microsoft|x|arm|AES-?|SHA-?|RSA-?|Base|UTF-?|INT)\s?\d+(?:\.\d+)*\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+){2,}\b/g, ' ').replace(/\b(?:24\/7|3D|2D|4K|5G|4G|B2B|B2C|O\(\w+\)|P\d|L\d|i18n|a11y|k8s|e2e)\b/gi, ' ');
  return /\d/.test(s) || NUMBER_WORDS.test(s);
}

export function writeChecks(doc, resume) {
  const out = [], passed = [];
  const add = f => out.push({ area: 'write', certainty: 'measured', evidence: [], cost: 0, ...f });
  const pass = (title, detail) => passed.push({ area: 'write', title, detail });
  const main = [...resume.bullets.experience, ...resume.bullets.projects];
  const all = [...main, ...resume.bullets.other];
  const parts = {};
  const text = resume.text;

  if (main.length >= 3) {
    const withNum = main.filter(hasNumber), without = main.filter(b => !hasNumber(b));
    const share = withNum.length / main.length;
    parts.numbers = { weight: 30, score: Math.min(1, share / 0.5) };
    if (share < 0.5) add({ id: 'numbers', level: share < 0.25 ? 'fix' : 'improve', title: `${withNum.length} of ${main.length} bullets show a number`, why: 'About half of recruiters in the Enhancv survey said they look for measurable results. Half of your bullets is a good target, not all of them.', evidence: without.slice(0, 4).map(b => cut(b, 130)), how: 'Add a real figure where you have one: users, time saved, percentage, size of data, team size. Never invent one.', all: without });
    else pass('Numbers', `${withNum.length} of ${main.length} bullets show a figure`);

    const weak = main.filter(b => WEAK.some(re => re.test(b)));
    parts.openings = { weight: 20, score: 1 - Math.min(1, weak.length / main.length * 2) };
    if (weak.length) add({ id: 'weak', level: weak.length > main.length / 4 ? 'fix' : 'improve', title: `${plural(weak.length, 'bullet')} ${weak.length === 1 ? 'starts' : 'start'} with a weak phrase`, why: 'Openings such as "Responsible for" describe a duty, not what you achieved.', evidence: weak.slice(0, 5).map(b => cut(b, 110)), how: 'Start with what you did yourself: Built, Tested, Measured, Designed. If you truly only helped, keep it honest and name your part.', all: weak });
    else pass('Bullet openings', 'No weak starts such as "Responsible for"');

    const first = {};
    for (const b of main) { const w = b.match(/^[A-Za-z-]+/)?.[0].toLowerCase(); if (w && (STRONG.has(w) || /ed$/.test(w))) first[w] = (first[w] ?? 0) + 1; }
    const rep = Object.entries(first).filter(([, n]) => n >= 4 && n > main.length * 0.25).sort((a, b) => b[1] - a[1]);
    parts.repeat = { weight: 10, score: rep.length ? Math.max(0, 1 - rep.reduce((n, [, c]) => n + c - 2, 0) / main.length * 2) : 1 };
    if (rep.length) add({ id: 'repeat', level: 'improve', title: 'The same verb starts many bullets', why: 'It reads as if every task was the same.', evidence: rep.map(([w, n]) => `"${w}" starts ${n} bullets`), how: 'Vary the verb where a more exact one fits.' });

    const long = main.filter(b => b.split(/\s+/).length > 38);
    parts.length = { weight: 15, score: 1 - Math.min(1, long.length / main.length * 1.5) };
    if (long.length) add({ id: 'long', level: 'improve', title: `${plural(long.length, 'bullet')} ${long.length === 1 ? 'is' : 'are'} longer than 38 words`, why: '72% of recruiters in the Enhancv survey asked for short bullets. Long ones get skipped.', evidence: long.slice(0, 3).map(b => `${b.split(/\s+/).length} words: ${cut(b, 110)}`), how: 'Split each into two, or cut the setup and keep the result.', all: long });
    else pass('Bullet length', 'All are 38 words or fewer');

    const ended = resume.jobs.filter(j => !j.end.now).flatMap(j => j.bullets).filter(b => PRESENT.has(b.match(/^[A-Za-z]+/)?.[0].toLowerCase()));
    if (ended.length) add({ id: 'tense', level: 'improve', title: 'A past job is written in the present tense', why: 'It looks as if the dates are wrong.', evidence: ended.slice(0, 3).map(b => cut(b, 90)), how: 'Use the past tense for jobs you have left: "Developed", not "Develop".' });

    const me = all.filter(b => /\b(?:I|I'm|I've)\b(?![/\d.+&-])|\b(?:my|myself)\b/.test(b.replace(/\b(?:Phase|Part|Class|Type|Level|Tier|Stage|Category|Grade)\s+I\b/g, '')));
    const cl = CLICHES.filter(c => new RegExp(`(?<![\\w-])${c.replace(/[-\s]/g, '[-\\s]')}(?![\\w])`, 'i').test(text));
    const uniqueCl = cl.filter((c, i) => cl.findIndex(x => x.replace(/-/g, ' ') === c.replace(/-/g, ' ')) === i);
    parts.tone = { weight: 10, score: Math.max(0, 1 - me.length * 0.15 - uniqueCl.length * 0.2) };
    if (me.length) add({ id: 'first-person', level: 'improve', title: 'Some bullets say "I" or "my"', why: 'Resumes are usually written without them, which also saves space.', evidence: me.slice(0, 3).map(b => cut(b, 90)), how: 'Drop the word and start with the verb.' });
    if (uniqueCl.length) add({ id: 'cliche', level: 'improve', title: `${plural(uniqueCl.length, 'empty phrase')} found`, why: 'Anyone can write these, so they prove nothing.', evidence: uniqueCl, how: 'Replace each with an example, or delete it.' });
    else pass('Empty phrases', 'None of the common ones');
  }

  const typos = [...new Set([...text.matchAll(/[A-Za-z]{4,}/g)].map(m => m[0]).filter(w => MISSPELLED.has(w.toLowerCase())))];
  const doubled = [...new Set([...text.matchAll(/\b(the|and|of|to|in|for|with|a|on|is|was|by|from|that)\s+\1\b/gi)].map(m => m[0]))];
  parts.spelling = { weight: 15, score: Math.max(0, 1 - typos.length * 0.34 - doubled.length * 0.2) };
  if (typos.length) add({ id: 'typos', level: 'fix', title: `${plural(typos.length, 'spelling mistake')}`, why: 'Recruiters notice them, and a misspelled skill cannot be found by a search.', evidence: typos.map(w => `${w} → ${MISSPELLED.get(w.toLowerCase())}`), how: 'Correct them. This check only knows common mistakes, so run a spell checker too.' });
  else pass('Common spelling mistakes', 'None found. This list is not complete, so run a spell checker too');
  if (doubled.length) add({ id: 'doubled', level: 'fix', title: 'A word is written twice in a row', why: 'An easy mistake to miss.', evidence: doubled, how: 'Delete one.' });
  const prose = text.replace(/\S*(?:https?:|www\.|\.com|\.in\b|\.io\b|@)\S*/g, ' ');
  const casing = CASING.filter(c => { const m = prose.match(new RegExp(`(?<![\\w./-])${c}(?![\\w./-])`, 'gi')); return m?.some(x => x !== c && x !== c.toUpperCase()); });
  if (casing.length) add({ id: 'casing', level: 'tip', certainty: 'possible', title: 'Product names with unusual capitals', why: 'Search ignores capitals, but technical readers notice.', evidence: casing.map(c => `Write it as ${c}`), how: 'Correct the capitals.' });

  const blanks = [...new Set([...text.matchAll(/\bX{1,2}\.X{1,2}\b|\bXX+\s?%|\[[^\]\n]{2,40}\]|<(?:your|insert|company|name)[^>\n]*>|\blorem ipsum\b|\bTODO\b|\b(?:your name|company name|job title here|first last)\b|\b(?:X{3}[-.\s]){2}X{4}\b/gi)].map(m => m[0]).filter(m => !/^\[(?:\d+|link|github|demo|live|code|pdf|paper|website|source|video|certificate|remote|[a-z+#., ]*(?:js|java|python|sql)[a-z+#., ]*)\]$/i.test(m)))];
  if (blanks.length) add({ id: 'placeholder', level: 'fix', title: 'Template text was left in', why: 'This is a blank you meant to fill in. A recruiter will notice it at once.', evidence: blanks.map(b => cut(text.split('\n').find(l => l.includes(b)) ?? b, 110)), how: 'Fill it in or delete the line.' });
  parts.unfinished = { weight: 10, score: blanks.length ? 0 : 1 };

  // --- Things worth knowing. None of these cost points.
  const months = monthsWorked(resume.jobs), years = months / 12;
  if (doc.pageCount > 1 && years < 5 && resume.jobs.length) add({ id: 'pages', level: 'tip', certainty: 'possible', title: `${doc.pageCount} pages for about ${years < 1 ? plural(months, 'month') : plural(Math.round(years), 'year')} of experience`, why: 'One page is the usual expectation early in a career.', how: 'Cut older or weaker points if you can reach one page.' });
  else if (doc.pageCount > 2) add({ id: 'pages', level: 'tip', certainty: 'possible', title: `${doc.pageCount} pages long`, why: '64% of recruiters in the Enhancv survey asked for one or two pages. Academic CVs are an exception.', how: 'Keep the last 10 to 15 years in detail and shorten the rest.' });
  else if (doc.pageCount) pass('Length', plural(doc.pageCount, 'page'));
  const abs = p => p.y * 12 + (p.m ?? 0);
  const dated = resume.jobs.filter(j => j.start.m !== null && (j.end.now || j.end.m !== null)).sort((a, b) => abs(a.start) - abs(b.start));
  const gaps = []; let reach = null;
  for (const j of dated) { if (reach !== null && abs(j.start) - reach > 6) gaps.push(`${abs(j.start) - reach - 1} months before ${j.text}`); reach = Math.max(reach ?? 0, abs(j.end)); }
  if (gaps.length) add({ id: 'gaps', level: 'tip', certainty: 'possible', title: 'There is a gap between jobs', why: 'A recruiter may ask about it. It is not a fault, and parsers do not score it.', evidence: gaps, how: 'Have a short honest answer ready, or list study or projects from that time.' });
  const recent = resume.jobs[0];
  if (recent && recent.bullets.length < 2) add({ id: 'thin-job', level: 'tip', certainty: 'possible', title: 'Your latest job has very little under it', why: 'It is the first thing recruiters read.', evidence: [recent.line], how: 'Add two to five bullets on what you achieved there.' });
  const skillLines = resume.sections.filter(s => s.type === 'skills').flatMap(s => s.lines).map(l => l.text).join('\n');
  if (skillLines) {
    const listed = [...findSkills(skillLines, 'hard').keys()];
    const used = findSkills(main.join('\n') + '\n' + resume.expLines.map(l => l.text).join('\n') + '\n' + resume.sections.filter(s => ['projects', 'certifications'].includes(s.type)).flatMap(s => s.lines).map(l => l.text).join('\n'), 'hard');
    const unproven = listed.filter(s => !used.has(s));
    if (listed.length >= 6 && unproven.length > listed.length / 2) add({ id: 'unproven', level: 'tip', certainty: 'possible', title: `${unproven.length} of ${listed.length} listed skills never appear in your work`, why: 'A recruiter may ask where you used them.', evidence: [unproven.slice(0, 14).join(', ')], how: 'Mention the important ones in a bullet. Remove any you could not discuss in an interview.' });
  }
  const lead = main.filter(b => /\b(?:led|mentored|managed|supervised|directed|headed|coached|trained|owned|spearheaded|founded|coordinated)\b/i.test(b));
  if (main.length >= 5 && years >= 4 && !lead.length) add({ id: 'leadership', level: 'tip', certainty: 'possible', title: 'No sign of leading people or projects', why: 'With several years of work, recruiters look for it in senior roles.', how: 'If you guided someone or owned a project, say so.' });

  const scored = Object.values(parts);
  const weight = scored.reduce((n, p) => n + p.weight, 0);
  const enough = main.length >= 3;
  return { findings: out, passed, parts, score: enough ? Math.round(scored.reduce((n, p) => n + p.weight * p.score, 0) / weight * 100) : null, bullets: main };
}
export { cut, plural };
