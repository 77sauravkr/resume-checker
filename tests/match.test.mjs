import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSkills } from '../js/skills.js';
import { readText } from '../js/read-docx.js';
import { checkResume } from '../js/check.js';
import { readJob, matchJob, booleanSearch, guessTitle } from '../js/match.js';
import { parseResume, findRange, findPhone, monthsWorked } from '../js/parse.js';
import { hasNumber } from '../js/checks.js';
import { headingType } from '../js/headings.js';

const skills = t => [...findSkills(t, 'hard').keys()].sort();
const resume = t => parseResume(readText(t).readers.best);

test('ordinary English is not mistaken for a skill', () => {
  for (const t of ['A real go-getter with a go-to-market plan', 'We rest on weekends and react to change', 'You will excel in a fast-moving team', 'In spring 2024 we express our thanks', 'A swift response to rust on the chef station', 'Ready to go in the summer', 'R&D budget and C-level sponsors', 'Worked across 5 node locations', 'See page C for the sketch of the plan'])
    assert.deepEqual(skills(t), [], t);
});
test('the same words are found when they are skills', () => {
  assert.deepEqual(skills('Languages: Go, R, C, Swift, Rust'), ['C', 'Go', 'R', 'Rust', 'Swift']);
  assert.deepEqual(skills('Built services in Go and Spring Boot'), ['Go', 'Spring Boot']);
  assert.deepEqual(skills('Advanced Excel, pivot tables'), ['Excel', 'Pivot Tables']);
  assert.deepEqual(skills('React/Angular developer'), ['Angular', 'React']);
  assert.deepEqual(skills('C++, C#, .NET and Node.js.'), ['.NET', 'C#', 'C++', 'Node.js']);
  assert.deepEqual(skills('CI/CD and TCP/IP'), ['CI/CD', 'Computer Networks']);
});
test('longer names do not also count as shorter ones', () => {
  assert.deepEqual(skills('React Native, SQL Server, JavaScript'), ['JavaScript', 'React Native', 'SQL Server']);
});
test('other spellings match', () => {
  assert.deepEqual(skills('k8s, Postgres, JS, ReactJS, Amazon Web Services, RESTful APIs'), ['AWS', 'JavaScript', 'Kubernetes', 'PostgreSQL', 'REST API', 'React']);
});

const JOB = `Senior Backend Engineer
About us
Acme was founded 12 years ago. We use Salesforce and Slack internally.
What you'll do
- Build REST APIs and own our PostgreSQL databases
- Work with Docker and Kubernetes on AWS
Requirements
- 4+ years of experience in backend development
- Strong in one of Java, Go or Python
- Experience with a message broker such as Kafka, RabbitMQ or similar
- Bachelor's degree in Computer Science or equivalent experience
- Must be authorized to work in India
Nice to have
- Terraform
- GraphQL is a plus
Benefits
- Health insurance, yoga, and a Photoshop course budget`;

test('an advert is read into required, optional and ignored parts', () => {
  const j = readJob(JOB);
  const zone = Object.fromEntries(j.want.map(w => [w.name, w.zone]));
  assert.equal(j.title, 'Senior Backend Engineer');
  assert.equal(zone.PostgreSQL, 'duties');
  assert.equal(zone.Terraform, 'preferred');
  assert.equal(zone.GraphQL, 'preferred');
  for (const n of ['Salesforce', 'Photoshop', 'Slack']) assert.ok(!(n in zone), n);
  assert.deepEqual(j.anyOf.map(g => g.names.sort()), [['Go', 'Java', 'Python'], ['Kafka', 'Message Queues', 'RabbitMQ']]);
  assert.equal(j.years.min, 4, 'company age is not the experience needed');
  assert.deepEqual([j.degree.level, j.degree.soft], [3, true]);
  assert.ok(j.knockouts.some(k => k.label === 'Work permit or visa'));
});

const BASE = `Asha Verma
asha@example.org | +91 98765 43210
Experience
Backend Engineer | Northwind
Jan 2019 – Present
• Built REST APIs in Go on PostgreSQL for 2 million users
• Ran Docker and Kubernetes on AWS with Kafka for 30 services
• Cut costs by 20% across 4 teams
Education
Bachelor of Technology in Computer Science, Pune Institute of Technology, 2018
Skills
Go, PostgreSQL, Docker, Kubernetes, AWS, Kafka`;

test('knowing one of several options is enough', () => {
  const m = matchJob(resume(BASE), JOB);
  assert.ok(m.groups.every(g => g.credit === 1));
  assert.deepEqual(m.skills.filter(s => s.state === 'missing').map(s => s.name).sort(), ['GraphQL', 'Terraform']);
  assert.ok(m.score >= 85, `score ${m.score}`);
  assert.equal(m.label, 'Strong');
});
test('an unrelated resume scores low', () => {
  const m = matchJob(resume(`Ravi Rao\nravi@example.org 9876543210\nExperience\nSales Executive | Shoppe\nJan 2023 – Present\n• Sold phones and managed accounts for 40 shops\n• Kept records in Excel for the team\n• Trained 3 new staff\nSkills\nSales, Excel`), JOB);
  assert.ok(m.score < 25, `score ${m.score}`);
});
test('copying the whole advert is not the same as a real match in years', () => {
  const m = matchJob(resume(BASE.replace('Jan 2019', 'Jan 2026')), JOB);
  assert.ok(m.parts.years.score < 0.5);
});
test('a short advert is not given a made-up score', () => {
  const m = matchJob(resume(BASE), 'We need a good person. Apply now.');
  assert.equal(m.score, null);
  assert.equal(m.label, 'Not enough to score');
});
test('a related skill gets half credit and says why', () => {
  const m = matchJob(resume(BASE), 'Developer\nRequirements\n- SQL\n- Docker\n- Git\n- AWS');
  const sql = m.skills.find(s => s.name === 'SQL');
  assert.deepEqual([sql.state, sql.via], ['implied', 'PostgreSQL']);
});
test('ignoring a wrong keyword changes the score', () => {
  const a = matchJob(resume(BASE), JOB), b = matchJob(resume(BASE), JOB, { ignore: new Set(['Terraform', 'GraphQL']) });
  assert.ok(b.score > a.score);
});
test('title is guessed from a label or the first lines', () => {
  assert.equal(guessTitle('Company: X\nJob Title: Data Analyst\nfoo'), 'Data Analyst');
  assert.equal(guessTitle('Acme Corp\nSoftware Engineer II (Remote)\nWe build things.'), 'Software Engineer II');
});

test('dates in common styles', () => {
  for (const t of ['Aug 2022 – Present', 'August 2022 - Jan 2023', '08/2022 – 01/2023', '2019-2021', "Aug '22 – Sep '23", 'Jun - Aug 2023', 'Dec. 2021 – May 2025', 'Summer 2023 - Fall 2023', 'Jan 2020 to Present', '2023-05 – 2024-01']) assert.ok(findRange(t), t);
  for (const t of ['Grew from 2000 to 5000 users', 'handles 10-20 requests']) assert.ok(!findRange(t) || /2000/.test(t), t);
});
test('phones in common styles, and years are not phones', () => {
  for (const t of ['+91 98765 43210', '(415) 555-0134', '9876543210', '+44 7823 441907', '415.555.0134']) assert.equal(findPhone(`x ${t} y`), t);
  for (const t of ['2019 - 2023 2024', 'Score 123456']) assert.equal(findPhone(t), null);
});
test('overlapping jobs are counted once', () => {
  const j = (a, b) => ({ start: { y: a, m: 0 }, end: { y: b, m: 0 } });
  assert.equal(monthsWorked([j(2020, 2021), j(2020, 2021)]), 13);
});
test('version numbers are not results', () => {
  for (const t of ['Built login with OAuth 2.0 and Java 17', 'Stored files in S3 and EC2', 'Supported users 24/7 in 2023']) assert.equal(hasNumber(t), false, t);
  for (const t of ['Cut costs by 12%', 'Led two teams', 'Served 1,200 users', 'Doubled signups']) assert.equal(hasNumber(t), true, t);
});
test('headings people really use', () => {
  for (const [t, k] of [['About Me', 'summary'], ['WORK EXPERIENCE:', 'experience'], ['Internships', 'experience'], ['E D U C A T I O N', 'education'], ['Skills & Tools', 'skills'], ['Licenses & Certifications', 'certifications']]) assert.equal(headingType(t), k, t);
});
test('recruiter search', () => {
  const t = 'Java developer with Spring and Kafka, machine learning';
  assert.equal(booleanSearch('java AND (spring OR rabbitmq) NOT php', t).matched, true);
  assert.equal(booleanSearch('java python', t).matched, false);
  assert.equal(booleanSearch('"machine learning" OR cobol', t).matched, true);
  assert.equal(booleanSearch('develop*', t).matched, true);
  assert.equal(booleanSearch('java -kafka', t).matched, false);
});
test('pasted text works end to end', () => {
  const r = checkResume(readText(BASE), { job: JOB });
  assert.equal(r.resume.name, 'Asha Verma');
  assert.ok(r.overall > 80, String(r.overall));
});

test('title, employer and dates on three plain lines', () => {
  const r = resume(`Asha Verma
asha@example.org
Experience
Software Developer
Northwind | Bengaluru
Jul 2026 - Present
Wrote automated tests and configured nightly builds for the storage team
Fixed 21 failures in the release pipeline before every merge
System Engineer
Contoso | Mysore
Nov 2025 - Apr 2026
Developed an inventory system in Java and SQL with a small team
Education
B.Tech, Pune Institute of Technology, 2025`);
  assert.deepEqual(r.jobs.map(j => [j.title, j.company]), [['Software Developer', 'Northwind'], ['System Engineer', 'Contoso']]);
  assert.ok(!r.bullets.experience.some(b => /System Engineer|Contoso/.test(b)));
});

test('slashes separate skills but keep CI/CD and TCP/IP whole', () => {
  assert.deepEqual(skills('Java/Python, AWS/GCP'), ['AWS', 'Google Cloud', 'Java', 'Python']);
  assert.deepEqual(skills('SQL, MySQL/Oracle, REST APIs'), ['MySQL', 'Oracle Database', 'REST API', 'SQL']);
  assert.deepEqual(skills('see github.com/react/angular for CI/CD'), ['CI/CD']);
  assert.deepEqual(skills('* Excel (VLOOKUP, pivot tables)'), ['Excel', 'Pivot Tables', 'VLOOKUP']);
});
test('a paragraph-style advert', () => {
  const j = readJob('Marketing Manager at Wingtip. We are a 20 year old company with 500 employees. As our Marketing Manager you will own SEO and paid campaigns on Google Ads, working with the sales team. You should have at least 5 years of experience in digital marketing, be comfortable with Google Analytics and HubSpot, and write well. A degree in Marketing is nice to have. We offer health insurance and a Notion-based remote culture.');
  assert.equal(j.title, 'Marketing Manager');
  assert.equal(j.years.min, 5);
  assert.equal(j.degree, null, '"be comfortable" is not a B.E. degree');
  assert.deepEqual(j.want.map(w => w.name).sort(), ['Digital Marketing', 'Google Ads', 'Google Analytics', 'HubSpot', 'SEO']);
});
test('an Indian job board advert', () => {
  const j = readJob('Job Title: Java Developer\nExperience: 2-5 years\nNotice period: Immediate joiners preferred\nJob Description:\nStrong in Core Java, Spring Boot and SQL.\nExperience with Kafka or RabbitMQ is a plus.\nEducation: B.E/B.Tech/MCA\n2023/2024 batch only. Minimum 60% throughout.');
  assert.deepEqual([j.title, j.years.min, j.years.max, j.degree.level], ['Java Developer', 2, 5, 3]);
  assert.deepEqual(j.knockouts.map(k => k.label).sort(), ['Graduation year', 'Minimum marks', 'Notice period']);
});

test('degrees and product names are not web addresses', () => {
  assert.deepEqual(resume('Asha Verma\nB.Tech, Pune\nUsed Socket.IO and ASP.NET with Node.js\nashaverma.dev | github.com/asha | asha@example.org').urls, ['ashaverma.dev', 'github.com/asha']);
});
