// Each file has a known answer, so this measures both misses and false alarms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check } from './load.mjs';

const GOOD = ['ok-single.pdf', 'ok-year-only.pdf', 'ok-numeric-dates.pdf', 'ok-about-me.pdf', 'ok-skill-rows.pdf', 'ok-white-on-dark.pdf', 'ok-dates-left.pdf', 'ok-word.docx', 'ok-word-header-repeat.docx'];
for (const name of GOOD) test(`${name}: no false alarms`, async () => {
  const r = await check(name);
  assert.deepEqual(r.findings.filter(f => f.certainty === 'measured').map(f => f.id), []);
  assert.equal(r.read.score, 100);
  assert.equal(r.resume.name, 'Asha Verma');
  assert.equal(r.resume.email, 'asha.verma@example.org');
  assert.equal(r.resume.phone, '+91 98765 43210');
  assert.deepEqual(r.resume.jobs.map(j => [j.title, j.company, j.bullets.length]), [['Backend Engineer', 'Northwind Labs', 4], ['Software Engineer', 'Contoso Systems', 3]]);
  assert.match(r.resume.education[0].degree, /Bachelor of Technology/);
  for (const reader of r.readers) assert.equal(reader.score, 1, reader.key);
});

// file -> the fault that must be named, and the only measured format faults allowed
const BAD = {
  'bad-scan.pdf': ['no-text'],
  'bad-columns-ordered.pdf': ['columns'],
  'bad-columns-mixed.pdf': ['columns'],
  'bad-hidden.pdf': ['hidden'],
  'bad-spaced.pdf': ['spaced'],
  'bad-no-contact.pdf': ['email', 'phone'],
  'bad-no-dates.pdf': ['no-dates'],
  'bad-email-link.pdf': ['email-differs'],
  'bad-contact-bottom.pdf': ['contact-low'],
  'bad-word-header.docx': ['docx-header'],
  'bad-word-textbox.docx': ['textbox'],
  'bad-word-table.docx': ['table'],
  'bad-word-hidden.docx': ['hidden'],
};
for (const [name, want] of Object.entries(BAD)) test(`${name}: finds ${want.join(' and ')} and nothing else`, async () => {
  const r = await check(name);
  assert.deepEqual(r.findings.filter(f => f.area === 'read' && f.certainty === 'measured').map(f => f.id).sort(), [...want].sort());
  assert.ok(r.read.score < 100);
});

test('columns stored in order score better than columns that are mixed', async () => {
  const ordered = await check('bad-columns-ordered.pdf'), mixed = await check('bad-columns-mixed.pdf');
  assert.ok(ordered.read.score > mixed.read.score + 15);
  assert.equal(ordered.resume.name, 'Asha Verma');
  assert.equal(mixed.resume.jobs.length, 2, 'the column-aware reading still recovers both jobs');
  assert.ok(ordered.readers.find(x => x.key === 'stream').score > 0.9);
  assert.ok(mixed.readers.find(x => x.key === 'across').score < 0.8);
});

test('writing faults are all named', async () => {
  const ids = (await check('bad-writing.pdf')).findings.map(f => f.id);
  for (const id of ['numbers', 'weak', 'typos', 'doubled', 'cliche', 'first-person', 'tense', 'date-mix']) assert.ok(ids.includes(id), id);
});
test('left-over template text is named', async () => {
  const f = (await check('bad-template.pdf')).findings.find(f => f.id === 'placeholder');
  assert.ok(f && f.evidence.length >= 2);
});
test('the same file always gets the same score', async () => {
  const [a, b] = [await check('ok-single.pdf'), await check('ok-single.pdf')];
  assert.equal(a.overall, b.overall);
});

const LAYOUTS = { 'right-sidebar': ['columns'], 'centered-serif': [], 'skill-grid3': [], 'two-pages': [], 'dates-right-loc': [], 'dark-sidebar': ['columns'], 'all-caps-names': [] };
for (const [name, want] of Object.entries(LAYOUTS)) test(`layout ${name}: right fields, ${want.length ? 'only the column warning' : 'no false alarms'}`, async () => {
  const r = await check(`layout-${name}.pdf`);
  assert.deepEqual(r.findings.filter(f => f.area === 'read' && f.certainty === 'measured').map(f => f.id), want);
  assert.match(r.resume.name, /^Daniel Reyes$/i);
  assert.deepEqual(r.resume.jobs.slice(0, 2).map(j => [j.title, j.company, j.bullets.length]), [['Account Manager', 'Litware Inc', 3], ['Sales Associate', 'Proseware Ltd', 2]]);
  if (name === 'two-pages') assert.deepEqual(r.resume.jobs.slice(2).map(j => [j.title, j.company, j.bullets.length]), [['Store Supervisor', 'Tailspin Toys', 5], ['Cashier', 'Wingtip Co', 16]]);
});
