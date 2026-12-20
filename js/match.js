// Compares a resume with one job advert.
import { findSkills, IMPLIES, skillByName } from './skills.js';
import { monthsWorked, degreeLevel } from './parse.js';

const REQUIRED = /\b(?:requirements?|required|must[- ]haves?|qualifications?|what you(?:'|’)?(?:ll)? need|what we(?:'|’)?re looking for|what you(?:'|’)?ll bring|what you bring|who you are|you have|you should have|skills|minimum|basic|essential|about you|eligibility|key skills|ideal candidate|your profile|experience)\b/i;
const PREFERRED = /\b(?:preferred|nice[- ]to[- ]haves?|good[- ]to[- ]haves?|bonus|desirable|desired|plus(?:es)?|pluses|extra credit|would be (?:a )?(?:great|nice|plus)|advantage)\b/i;
const DUTIES = /\b(?:responsibilit(?:y|ies)|what you(?:'|’)?ll do|what you will do|the role|your role|role overview|duties|day[- ]to[- ]day|job description|about the (?:role|job|position)|in this role|your impact|key job)\b/i;
const IGNORE = /\b(?:benefits|perks|what we offer|we offer|why join|why work|about us|about the company|who we are|our company|our culture|our values|equal opportunity|eeo|diversity|compensation|salary|how to apply|application process|disclaimer|privacy|life at)\b/i;
const IGNORE_LINE = /\b(?:equal (?:employment )?opportunity|without regard to|reasonable accommodation|health insurance|paid time off|401\(?k\)?|parental leave|background check|protected veteran|all qualified applicants|we are committed to)\b/i;
const ANY_OF = /\b(?:one|any|either|some|few) (?:or (?:more|two) )?of\b|\bsuch as\b|\be\.?g\.?\b|\bfor example\b|\blike\b|\bor (?:similar|equivalent|other|related)\b|\bor\b/i;

/** Splits an advert into lines tagged required / preferred / duties / ignore. */
export function splitJob(raw) {
  const lines = raw.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  let zone = 'duties';
  const out = [];
  for (const line of lines) {
    const bare = line.replace(/^[•\-–*#\s]+|[:*#\s]+$/g, '');
    const isHead = bare.split(/\s+/).length <= 7 && !/[.;,]$/.test(line) && (/:$/.test(line) || !/^[•\-–*]\s/.test(line));
    if (isHead) {
      const next = IGNORE.test(bare) ? 'ignore' : PREFERRED.test(bare) ? 'preferred' : REQUIRED.test(bare) && !/\d/.test(bare) ? 'required' : DUTIES.test(bare) ? 'duties' : null;
      if (next) { zone = next; if (!findSkills(bare, 'hard').size) continue; }
    }
    // A long single paragraph mixes everything, so judge each sentence.
    for (const s of line.length > 260 ? line.split(/(?<=[.;!?])\s+(?=[A-Z])/) : [line]) {
      if (IGNORE_LINE.test(s)) { out.push({ text: s, zone: 'ignore' }); continue; }
      out.push({ text: s, zone: zone === 'ignore' ? 'ignore' : PREFERRED.test(s) && !/\bplus\b(?! point)\s+\w/i.test(s.replace(/(?:is|are|a|an|be) (?:a )?(?:big |huge |strong )?plus\b/i, 'preferred')) ? 'preferred' : /\b(?:must have|required|mandatory|minimum)\b/i.test(s) ? 'required' : zone });
    }
  }
  return out;
}

export function guessTitle(raw) {
  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 12);
  const labelled = raw.match(/^\s*(?:job title|position|role|title|designation)\s*[:\-–]\s*(.{3,80})$/im);
  if (labelled) return labelled[1].trim();
  const T = /\b(?:engineer|developer|manager|analyst|designer|consultant|intern|architect|administrator|associate|director|lead|specialist|coordinator|executive|scientist|teacher|nurse|accountant|technician|officer|assistant|representative|writer|editor|recruiter|sde|sdet|tester|programmer|trainee)\b/i;
  const hit = lines.find(l => l.length < 80 && T.test(l) && !/[.!?]$/.test(l) && !/^(?:we|you|our|as|the|about|join)\b/i.test(l));
  if (hit) return hit.replace(/\s*[(|–—].*$/, '').replace(/\s-\s.*$/, '').trim();
  const prose = raw.match(/(?:^|\b(?:looking for|seeking|hiring|hire|join us as|[Aa]s (?:our|the))\b)\s*(?:an?\s+)?((?:[A-Z][\w+#./-]*\s+){0,5}(?:Engineer|Developer|Manager|Analyst|Designer|Intern|Architect|Specialist|Scientist|Consultant|Associate|Executive|Lead))\b/);
  return prose?.[1].trim() ?? '';
}

/** Which skills the advert asks for, with "any one of these" lists kept together. */
export function readJob(raw) {
  const lines = splitJob(raw);
  const useful = lines.filter(l => l.zone !== 'ignore');
  const want = new Map();     // skill -> { zone, count, word }
  const groups = [];
  const rank = { required: 3, duties: 2, preferred: 1 };
  for (const { text, zone } of useful) {
    const found = findSkills(text, 'hard');
    const hits = [...found.values()].flatMap(f => f.hits.slice(0, 1).map(h => ({ ...h, name: f.skill.name }))).sort((a, b) => a.index - b.index);
    const grouped = new Set();
    if (hits.length > 1 && (ANY_OF.test(text) || /[A-Za-z+#)]\/[A-Za-z(]/.test(text))) {
      let run = [hits[0]];
      const close = () => {
        if (run.length > 1) {
          const inside = text.slice(run[0].index, run.at(-1).end), lead = text.slice(Math.max(0, run[0].index - 45), run[0].index), tail = text.slice(run.at(-1).end, run.at(-1).end + 30);
          const slash = run.slice(1).every((h, i) => /^\s*\/\s*$/.test(text.slice(run[i].end, h.index)));
          if (/\bor\b/i.test(inside) || slash || /(?:one|any|either|some|few) (?:or (?:more|two) )?of\b[^.]*$|such as\W*$|e\.?g\.?\W*$|for example\W*$|\blike\W*$/i.test(lead) || /^\s*,?\s*\(?(?:or (?:similar|equivalent|other|related)|etc)/i.test(tail)) {
            // In "a message broker such as Kafka or RabbitMQ" the general term and the examples are one request.
            const general = hits.find(h => h.end <= run[0].index && /^s?\s*[,(]?\s*(?:such as|like|e\.?g\.?,?|for example,?|including|\()\s*$/i.test(text.slice(h.end, run[0].index)));
            const all = general ? [general, ...run] : run;
            groups.push({ names: all.map(h => h.name), zone, text });
            all.forEach(h => grouped.add(h.name));
          }
        }
      };
      for (const h of hits.slice(1)) {
        const between = text.slice(run.at(-1).end, h.index);
        if (/^[\s,/()&]*(?:(?:and\/or|or|and)[\s,(]*)?$/i.test(between)) run.push(h); else { close(); run = [h]; }
      }
      close();
    }
    for (const h of hits) {
      if (grouped.has(h.name)) continue;
      const old = want.get(h.name);
      want.set(h.name, { name: h.name, word: old?.word ?? h.text, zone: old && rank[old.zone] >= rank[zone] ? old.zone : zone, count: (old?.count ?? 0) + found.get(h.name).hits.length });
    }
  }
  // A skill that is also asked for on its own does not need its group.
  const seen = new Set();
  const anyOf = groups.filter(g => !g.names.some(n => want.has(n))).filter(g => { const k = [...g.names].sort().join(); return !seen.has(k) && seen.add(k); });
  const soft = [...findSkills(useful.map(l => l.text).join('\n'), 'soft').keys()];
  const text = useful.map(l => l.text).join('\n');
  return { lines, text, want: [...want.values()], anyOf, soft, title: guessTitle(raw), years: readYears(useful), degree: readDegree(useful), terms: otherTerms(useful, want, anyOf), knockouts: readKnockouts(raw) };
}

export function readYears(lines) {
  let best = null;
  for (const { text, zone } of lines) {
    if (zone === 'preferred') continue;
    for (const m of text.matchAll(/(\d{1,2})(?:\s*\+|\s*(?:-|–|—|to)\s*(\d{1,2})\s*\+?)?\s*(?:years?|yrs?)\b/gi)) {
      const around = text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 70);
      if (!/experience|\bexp\b|working|professional|hands-on|background|as an? /i.test(around)) continue;
      if (/\b(?:founded|history|company|for over|years old|age|contract|bond|warranty|in business|of excellence)\b/i.test(around) && !/experience (?:in|with|as|of)|years(?:'|’)? (?:of )?(?:\w+ )?experience/i.test(around)) continue;
      const min = +m[1];
      if (min > 25) continue;
      if (!best || min > best.min) best = { min, max: m[2] ? +m[2] : null, text: text.slice(0, 200) };
    }
  }
  if (!best && lines.some(l => /\b(?:freshers?|new grad(?:uate)?s?|entry[- ]level|no experience (?:required|needed))\b/i.test(l.text))) best = { min: 0, max: 1, text: 'Entry level' };
  return best;
}

function readDegree(lines) {
  let best = null;
  for (const { text, zone } of lines) {
    if (zone === 'preferred') continue;
    const be = /\bB\.?E\.?(?=[\s/,(])/.test(text);   // case matters: "be" is an ordinary word
    if (!be && !/\b(?:degree|bachelor|master|b\.?\s?tech|m\.?\s?tech|mba|mca|bca|ph\.?d|diploma|graduate|graduation)/i.test(text)) continue;
    const levels = [[3, /\bbachelor|\bb\.?\s?tech|\bb\.?sc|\bbca|\bbcom|graduate degree|\bgraduation\b/i], [4, /\bmaster|\bm\.?\s?tech|\bmba|\bmca|\bm\.?sc/i], [5, /\bph\.?d|doctorate/i], [2, /\bdiploma|associate(?:'s)? degree/i]].filter(([, re]) => re.test(text)).map(([n]) => n);
    if (be) levels.push(3);
    const level = levels.length ? Math.min(...levels) : /\bdegree\b/i.test(text) ? 3 : null;
    if (!level) continue;
    const soft = /equivalent (?:practical |work |professional |industry )?experience|or equivalent/i.test(text);
    if (!best || level > best.level) best = { level, soft, text: text.slice(0, 200) };
  }
  return best;
}
const LEVEL_NAME = { 0: 'none found', 1: 'high school', 2: 'diploma', 3: "bachelor's degree", 4: "master's degree", 5: 'doctorate' };

const COMMON = new Set(`about above across after all also an and any are as at be been being both but by can candidate candidates career careers client clients company could day do each end ensure environment etc every experience for from full get good great have help high how if in including industry information into is it its job join key kind knowledge like looking make many may more most must need new no not of on one only opportunity or other our out over own people plus position preferred product products project projects provide quality related required requirements responsibilities role services should skills so solutions some strong such support systems take team teams than that the their them they this through time to together tools top understanding up us use using value we well what when where which while who will with within work working world would years you your ability able bachelor bachelors master degree computer science engineering india usa uk remote hybrid bengaluru bangalore hyderabad pune mumbai delhi chennai noida gurgaon london monday tuesday wednesday thursday friday january february march april june july august september october november december inr usd lpa ctc eeo am pm st nd th id hr ceo cto minimum maximum basic proficiency familiarity excellent description overview note location type time status permanent contract immediate joiner software engineer developer senior junior lead manager analyst intern design build develop write create manage drive own deliver collaborate partner participate contribute maintain implement test deploy work bonus nice responsibilities qualifications duties apply`.split(/\s+/));
/** Names and acronyms that are not in our dictionary, so an unusual skill is not silently ignored. */
function otherTerms(lines, want, anyOf) {
  const counts = new Map();
  for (const { text, zone } of lines) {
    const known = [...findSkills(text).values()].flatMap(f => f.hits);
    for (const m of text.matchAll(/(?<![\w@/.-])(?:[A-Z][A-Za-z0-9+#]*(?:\.[a-z]+)?[A-Z0-9+#][A-Za-z0-9+#]*|[A-Z]{2,}[0-9]*)(?![\w@-])/g)) {
      const t = m[0];
      if (t.length < 2 || t.length > 22 || COMMON.has(t.toLowerCase()) || /^\d+$/.test(t)) continue;
      if (text === text.toUpperCase()) continue;
      if (known.some(h => m.index >= h.index && m.index < h.end)) continue;
      const c = counts.get(t) ?? { name: t, count: 0, zone };
      c.count++; if (zone === 'required') c.zone = zone;
      counts.set(t, c);
    }
  }
  return [...counts.values()].filter(c => c.zone === 'required' || c.count > 1).sort((a, b) => b.count - a.count).slice(0, 12);
}

const KNOCK = [
  ['Work permit or visa', /\b(?:work authori[sz]ation|authori[sz]ed to work|visa sponsorship|sponsorship|work permit|right to work|us citizen|citizenship)\b/i],
  ['Security clearance', /\bsecurity clearance\b/i],
  ['Location or office days', /\b(?:on-?site|in-office|hybrid|work from office|wfo|relocat\w+|must be (?:based|located)|days (?:a|per) week in)\b/i],
  ['Shift or travel', /\b(?:night shift|rotational shifts?|24\s?[x/]\s?7|weekend(?:s)? (?:work|support)|on-call|travel (?:up to|required)|\d+% travel)\b/i],
  ['Graduation year', /\b(?:20[12]\d)\s*(?:\/|,|&|and|or|-|–)?\s*(?:20[12]\d)?\s*(?:batch|pass-?outs?|graduates?|grads?)\b|\b(?:batch of|graduat(?:ed|ing) in|pass(?:ed|ing) out in)\s*20\d\d/i],
  ['Minimum marks', /\b(?:\d{2}\s?%|\d(?:\.\d)?\s*(?:c?gpa))\s*(?:or above|and above|throughout|aggregate|minimum)?|\b(?:no (?:active )?backlogs?)\b/i],
  ['Notice period', /\b(?:notice period|immediate joiners?|join (?:immediately|within))\b/i],
  ['Bond or agreement', /\b(?:service (?:bond|agreement)|\d+[- ](?:year|month) bond)\b/i],
  ['Licence or certificate', /\b(?:driv(?:ing|er['’]?s) licen[cs]e|licensed|valid licen[cs]e|certification (?:is )?(?:required|mandatory))\b/i],
  ['Language', /\b(?:fluent|proficien\w+|native)\s+(?:in\s+)?(?:english|hindi|french|german|spanish|japanese|mandarin|arabic|kannada|tamil|telugu|marathi)\b/i],
];
function readKnockouts(raw) {
  const sentences = raw.split(/\n|(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  return KNOCK.map(([label, re]) => { const s = sentences.find(x => re.test(x) && !/without regard|equal opportunity/i.test(x)); return s && { label, text: s.length > 180 ? s.slice(0, 179) + '…' : s }; }).filter(Boolean);
}

const plainWords = t => (t ?? '').toLowerCase().replace(/[^a-z0-9+#\s]/g, ' ').split(/\s+/).filter(Boolean);
const LEVELS = new Set('senior sr junior jr lead principal staff associate i ii iii iv l3 l4 l5 1 2 3 entry level mid the of and a for trainee intern graduate'.split(' '));
const TITLE_SAME = { developer: 'engineer', programmer: 'engineer', swe: 'engineer', sde: 'engineer', development: '', fullstack: 'full stack', frontend: 'front end', backend: 'back end' };
const titleCore = t => [...new Set(plainWords(t).flatMap(w => (TITLE_SAME[w] ?? w).split(' ')).filter(w => w && !LEVELS.has(w)))];

export const WEIGHTS = { skills: 60, title: 13, years: 10, degree: 9, soft: 4, terms: 4 };
const ZONE_WEIGHT = { required: 1, duties: 0.7, preferred: 0.35 };

/** @param opts { ignore: Set of names, title } */
export function matchJob(resume, raw, opts = {}) {
  const ignore = opts.ignore ?? new Set();
  const job = readJob(raw);
  if (opts.title) job.title = opts.title;
  const have = findSkills(resume.text);
  const proofText = [...resume.sections.filter(s => ['experience', 'projects', 'certifications', 'achievements', 'activities'].includes(s.type)).flatMap(s => s.lines)].map(l => l.text).join('\n');
  const proven = findSkills(proofText);
  const impliedBy = name => [...have.keys()].find(k => IMPLIES[k]?.includes(name));
  const grade = (name, word) => {
    if (have.has(name)) {
      const f = have.get(name);
      const literal = !word || new RegExp(`(?<![\\w])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i').test(resume.text);
      return { state: 'have', credit: 1, count: f.hits.length, wording: literal ? null : f.hits[0].text, proven: proven.has(name) };
    }
    const via = impliedBy(name);
    return via ? { state: 'implied', credit: 0.5, via } : { state: 'missing', credit: 0 };
  };

  const skills = job.want.filter(w => !ignore.has(w.name)).map(w => ({ ...w, ...grade(w.name, w.word), weight: ZONE_WEIGHT[w.zone] * Math.min(1.5, 1 + (w.count - 1) * 0.15) * (new RegExp(`\\b${w.name.replace(/[^\w ]/g, '.')}`, 'i').test(job.title) ? 1.3 : 1) }));
  const groups = job.anyOf.map(g => ({ ...g, names: g.names.filter(n => !ignore.has(n)) })).filter(g => g.names.length).map(g => {
    const graded = g.names.map(n => ({ name: n, ...grade(n) }));
    const top = graded.reduce((a, b) => (b.credit > a.credit ? b : a));
    return { ...g, options: graded, state: top.state, credit: top.credit, met: top.credit === 1 ? top.name : null, weight: ZONE_WEIGHT[g.zone] };
  });
  const parts = {};
  const asks = [...skills, ...groups];
  const total = asks.reduce((n, a) => n + a.weight, 0);
  if (asks.length) parts.skills = { label: 'Hard skills', score: asks.reduce((n, a) => n + a.weight * a.credit, 0) / total, note: `${asks.filter(a => a.credit === 1).length} of ${asks.length} requirements found` };

  if (job.title) {
    const want = titleCore(job.title), exact = resume.text.toLowerCase().includes(job.title.toLowerCase());
    const titles = [...resume.jobs.map(j => j.title).filter(Boolean), ...resume.sections.filter(s => s.type === 'top' || s.type === 'summary').flatMap(s => s.lines.map(l => l.text))];
    let top = 0, near = null;
    if (want.length) for (const t of titles) { const c = titleCore(t); const s = want.filter(w => c.includes(w)).length / want.length; if (s > top) { top = s; near = t; } }
    parts.title = { label: 'Job title', score: exact ? 1 : top * 0.9, note: exact ? `"${job.title}" appears in your resume` : near && top >= 0.5 ? `Closest match: ${near.slice(0, 70)}` : `"${job.title}" does not appear`, exact };
  }
  if (job.years) {
    const months = monthsWorked(resume.jobs), got = months / 12;
    const score = job.years.min === 0 ? 1 : Math.min(1, got / job.years.min);
    parts.years = { label: 'Years of experience', score: score >= 0.92 ? 1 : score, note: `Asks for ${job.years.min}${job.years.max ? ' to ' + job.years.max : '+'} years. Your dates add up to ${got < 1 ? `${months} months` : `${got.toFixed(1)} years`}` };
  }
  if (job.degree) {
    const got = Math.max(0, ...resume.education.map(e => degreeLevel(e.degree)));
    parts.degree = { label: 'Education', score: got >= job.degree.level ? 1 : job.degree.soft && resume.jobs.length ? 0.7 : got === job.degree.level - 1 ? 0.4 : 0, note: `Asks for a ${LEVEL_NAME[job.degree.level]}${job.degree.soft ? ' or equivalent experience' : ''}. Yours: ${LEVEL_NAME[got]}` };
  }
  const soft = job.soft.filter(n => !ignore.has(n)).map(n => ({ name: n, state: have.has(n) ? 'have' : 'missing' }));
  if (soft.length) parts.soft = { label: 'Soft skills', score: soft.filter(s => s.state === 'have').length / soft.length, note: `${soft.filter(s => s.state === 'have').length} of ${soft.length} mentioned` };
  const terms = job.terms.filter(t => !ignore.has(t.name)).map(t => ({ ...t, state: new RegExp(`(?<![\\w])${t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i').test(resume.text) ? 'have' : 'missing' }));
  if (terms.length) parts.terms = { label: 'Other names and acronyms', score: terms.filter(t => t.state === 'have').length / terms.length, note: `${terms.filter(t => t.state === 'have').length} of ${terms.length} found` };

  const used = Object.entries(parts);
  const weight = used.reduce((n, [k]) => n + WEIGHTS[k], 0);
  // Like Workday, refuse to score when the advert gives too little to compare.
  const enough = asks.length >= 3;
  const score = enough ? Math.round(used.reduce((n, [k, p]) => n + WEIGHTS[k] * p.score, 0) / weight * 100) : null;
  const counts = [...have.entries()].filter(([n, f]) => f.skill.kind === 'hard' && f.hits.length > 9).map(([n, f]) => ({ name: n, count: f.hits.length }));
  return { job, parts, skills, groups, soft, terms, score, label: score === null ? 'Not enough to score' : score >= 80 ? 'Strong' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Low', stuffed: counts, extra: [...have.entries()].filter(([n, f]) => f.skill.kind === 'hard' && !job.want.some(w => w.name === n) && !job.anyOf.some(g => g.names.includes(n))).map(([n]) => n) };
}

/** Recruiter-style search: java AND (spring OR kafka) NOT php, "exact phrase". Plain spaces mean AND. */
export function booleanSearch(query, text) {
  const tokens = query.match(/"[^"]*"|\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const terms = [];
  const test = t => {
    const word = t.replace(/^"|"$/g, '').trim();
    if (!word) return true;
    const star = word.endsWith('*');
    const hit = new RegExp(`(?<![\\w])${word.replace(/\*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}${star ? '' : '(?![\\w])'}`, 'i').test(text);
    terms.push({ word, hit });
    return hit;
  };
  const or = () => { let v = and(); while (/^(?:or|\|\|?)$/i.test(tokens[i] ?? '')) { i++; const r = and(); v = v || r; } return v; };
  const and = () => { let v = not(); while (i < tokens.length && tokens[i] !== ')' && !/^(?:or|\|\|?)$/i.test(tokens[i])) { if (/^(?:and|&&?)$/i.test(tokens[i])) { i++; if (i >= tokens.length) break; } const r = not(); v = v && r; } return v; };
  const not = () => { if (/^not$/i.test(tokens[i] ?? '')) { i++; return !not(); } if (/^-\w/.test(tokens[i] ?? '')) return !test(tokens[i++].slice(1)); if (tokens[i] === '(') { i++; const v = or(); if (tokens[i] === ')') i++; return v; } return tokens[i] === undefined ? true : test(tokens[i++]); };
  let matched = tokens.length > 0;
  while (i < tokens.length) { const v = or(); matched = matched && v; if (tokens[i] === ')') i++; }
  return { matched, terms };
}
export { LEVEL_NAME, skillByName };
