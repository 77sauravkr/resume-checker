// One entry point: document in, full report out. No network, no randomness: same file, same score.
import { parseResume } from './parse.js';
import { readChecks, writeChecks, fieldSurvival } from './checks.js';
import { matchJob } from './match.js';

/** Good writing cannot rescue a file that software misreads, so the total stays within 10 points of "readable". */
export function overallScore(read, match, write) {
  const mix = (match !== null ? [[read, 35], [match, 45], [write, 20]] : [[read, 60], [write, 40]]).filter(([s]) => s !== null);
  return Math.min(read + 10, Math.round(mix.reduce((n, [s, w]) => n + s * w, 0) / mix.reduce((n, [, w]) => n + w, 0)));
}

export function checkResume(doc, { file, job, jobTitle, ignore, dismissed = new Set(), text } = {}) {
  const resume = parseResume(doc.readers.best);
  const read = readChecks(doc, resume, file);
  const readers = [];
  if (!read.fatal) {
    const defs = doc.kind === 'pdf'
      ? [['stream', 'File order', 'Takes text in the order the file stores it'], ['across', 'Line by line', 'Reads straight across the page']]
      : doc.kind === 'docx' ? [['stream', 'Main text only', 'Skips page headers, footers and text boxes'], ['across', 'Row by row', 'Joins table cells that sit side by side']] : [];
    for (const [key, name, how] of defs) {
      const other = parseResume(doc.readers[key]);
      readers.push({ key, name, how, lines: doc.readers[key], ...fieldSurvival(resume, other) });
    }
  }
  const write = read.fatal ? { findings: [], passed: [], score: null, bullets: [], parts: {} } : writeChecks(doc, resume);
  const match = job?.trim() && !read.fatal ? matchJob(resume, job, { ignore, title: jobTitle }) : null;

  const live = read.findings.filter(f => !dismissed.has(f.id));
  let readScore = Math.max(read.fatal ? 3 : 10, 100 - live.reduce((n, f) => n + f.cost, 0));
  if (read.fatal && !live.some(f => f.cost > 50)) readScore = 3;
  const overall = overallScore(readScore, match?.score ?? null, write.score);
  const order = { fix: 0, improve: 1, tip: 2 };
  const findings = [...read.findings, ...write.findings].sort((a, b) => order[a.level] - order[b.level] || b.cost - a.cost);
  return { resume, readers, read: { ...read, score: readScore }, write, match, overall, findings, passed: [...read.passed, ...write.passed], fatal: !!read.fatal };
}
