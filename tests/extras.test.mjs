import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, load } from './load.mjs';
import { readDocx } from '../js/read-docx.js';
import { checkResume } from '../js/check.js';
import { cleanDocx } from '../js/export.js';
import { inventedNumbers, pickModel } from '../js/ai.js';
import { detectAts } from '../js/ats.js';

for (const name of ['bad-columns-mixed.pdf', 'bad-columns-ordered.pdf', 'bad-word-table.docx', 'bad-word-header.docx', 'ok-single.pdf']) test(`clean copy of ${name} loses no job, contact detail or bullet`, async () => {
  const before = await check(name);
  const after = checkResume(readDocx(cleanDocx(before.resume)), { file: { name: 'x.docx', size: 9000 } });
  assert.equal(after.read.score, 100);
  assert.deepEqual([after.resume.name, after.resume.email, after.resume.phone], ['Asha Verma', 'asha.verma@example.org', '+91 98765 43210']);
  const jobs = r => r.resume.jobs.map(j => [j.title, j.company, j.text, j.bullets.length]);
  assert.deepEqual(jobs(after), jobs(before));
  const words = r => new Set(r.resume.text.toLowerCase().match(/[a-z0-9@.+]{3,}/g));
  const now = words(after);
  assert.deepEqual([...words(before)].filter(w => !now.has(w) && !['contact', 'profile'].includes(w)), []);
});
test('AI text with a new number is caught, placeholders are allowed', () => {
  assert.deepEqual(inventedNumbers('Built an API for 1,200 users', 'Built an API for 1200 users, cutting time by 15%'), ['15']);
  assert.deepEqual(inventedNumbers('Built an API', 'Built an API for [how many, e.g. 500?] users'), []);
});
test('newest stable Flash model is chosen', () => {
  const m = name => ({ name, supportedGenerationMethods: ['generateContent'] });
  assert.equal(pickModel(['models/gemini-2.5-flash', 'models/gemini-3.8-flash', 'models/gemini-3.8-flash-image', 'models/gemini-3.8-flash-lite', 'models/gemini-4.0-pro'].map(m)), 'models/gemini-3.8-flash');
});
test('hiring system is read from the link, and unknown ones are not guessed', () => {
  assert.equal(detectAts('https://boards.greenhouse.io/acme/jobs/1').name, 'Greenhouse');
  assert.equal(detectAts('https://acme.wd5.myworkdayjobs.com/x').name, 'Workday');
  assert.equal(detectAts('https://careers.example.com/1').name, null);
  assert.equal(detectAts('https://www.naukri.com/job').name, null);
});
test('broken files give a clear message', async () => {
  assert.throws(() => readDocx(new Uint8Array([80, 75, 1, 2, 3])), /not a valid \.docx/);
});

for (const name of ['bad-hidden.pdf', 'bad-word-hidden.docx']) test(`${name}: hidden keywords earn nothing`, async () => {
  const r = await check(name, { job: 'Java Developer\nRequirements\n- Java\n- Spring Boot\n- Kafka\n- Terraform\n- Docker' });
  assert.deepEqual(r.match.skills.filter(s => s.state === 'have').map(s => s.name), ['Docker']);
  assert.ok(r.overall <= r.read.score + 10);
});
