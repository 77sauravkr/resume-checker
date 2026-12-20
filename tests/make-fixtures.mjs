// Builds resumes with known faults. The person is made up. Run: node tests/make-fixtures.mjs  (needs Google Chrome)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipSync, strToU8 } from 'fflate';
import { createCanvas } from '@napi-rs/canvas';

const out = path.join(import.meta.dirname, 'fixtures');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const work = fs.mkdtempSync(path.join((process.env.TMPDIR ?? '/tmp'), 'fixtures-'));

const jobs = [
  ['Backend Engineer', 'Northwind Labs', 'Aug 2022 – Present', ['Built a payments API in Go and PostgreSQL that handles 40,000 orders a day', 'Reduced page load time by 35% by adding Redis caching to the product service', 'Led a team of 4 engineers through a move from EC2 to Kubernetes', 'Wrote integration tests that cut failed releases from 6 a month to 1']],
  ['Software Engineer', 'Contoso Systems', 'Jun 2019 – Jul 2022', ['Developed a reporting dashboard in React and Node.js used by 1,200 store managers', 'Automated nightly data checks with Python, saving 10 hours of manual work a week', 'Migrated 3 legacy services to Docker without downtime']],
];
const contact = 'Pune, India | +91 98765 43210 | asha.verma@example.org | linkedin.com/in/ashaverma';
const skills = 'Go, Python, JavaScript, React, Node.js, PostgreSQL, Redis, Docker, Kubernetes, AWS, Git';
const css = 'body{font:10.5pt/1.4 Arial;margin:0;color:#111}h1{font-size:22pt;margin:0}h2{font-size:12pt;margin:12pt 0 4pt;border-bottom:1px solid #999}ul{margin:3pt 0 8pt;padding-left:16pt}.r{display:flex;justify-content:space-between}b{font-weight:700}p{margin:2pt 0}@page{size:A4;margin:16mm}';
const jobHtml = (list = jobs, f = x => x) => list.map(([t, c, d, b]) => `<div class=r><b>${t}</b><span>${f(d)}</span></div><p>${c}</p><ul>${b.map(x => `<li>${x}</li>`).join('')}</ul>`).join('');
const edu = (d = '2015 – 2019') => `<div class=r><b>Bachelor of Technology in Computer Science</b><span>${d}</span></div><p>Pune Institute of Technology</p>`;
const plain = (o = {}) => `<style>${css}${o.css ?? ''}</style>${o.before ?? ''}<h1>Asha Verma</h1><p>${o.contact ?? contact}</p><h2>${o.hs ?? 'Summary'}</h2><p>Backend engineer with six years of experience in payments and retail software.</p><h2>${o.h ?? 'Experience'}</h2>${o.jobs ?? jobHtml()}<h2>Education</h2>${o.edu ?? edu()}<h2>Skills</h2><p>${o.skills ?? skills}</p>${o.after ?? ''}`;

const sideParts = `<h2>Contact</h2><p>+91 98765 43210</p><p>asha.verma@example.org</p><p>Pune, India</p><h2>Skills</h2>${skills.split(', ').map(s => `<p>${s}</p>`).join('')}<h2>Education</h2><p>B.Tech Computer Science</p><p>Pune Institute of Technology</p><p>2015 – 2019</p>`;
const mainParts = `<h1>Asha Verma</h1><h2>Summary</h2><p>Backend engineer with six years of experience in payments and retail software.</p><h2>Experience</h2>${jobHtml()}`;
// Absolutely placed lines, written alternately left/right, as some design tools export them.
const interleaved = () => {
  const L = ['Asha Verma', 'CONTACT', '+91 98765 43210', 'asha.verma@example.org', 'Pune, India', 'SKILLS', ...skills.split(', '), 'EDUCATION', 'B.Tech Computer Science', 'Pune Institute of Technology', '2015 – 2019'];
  const R = ['EXPERIENCE', ...jobs.flatMap(([t, c, d, b]) => [t, `${c}, ${d}`, ...b.flatMap(x => { const w = x.split(' '); const h = Math.ceil(w.length / 2); return ['• ' + w.slice(0, h).join(' '), w.slice(h).join(' ')]; })])];
  let h = '';
  for (let i = 0; i < Math.max(L.length, R.length); i++) {
    const st = t => (t === t.toUpperCase() && /[A-Z]{5}/.test(t) ? 'font-weight:700;' : '') + (t === 'Asha Verma' ? 'font-size:15pt;font-weight:700;' : '');
    if (L[i]) h += `<div style="position:absolute;left:0;top:${i * 18}pt;${st(L[i])}">${L[i]}</div>`;
    if (R[i]) h += `<div style="position:absolute;left:190pt;top:${i * 18}pt;${st(R[i])}">${R[i]}</div>`;
  }
  return `<style>${css}</style>${h}`;
};

const pages = {
  // Sound files. Nothing below may report a format fault.
  'ok-single': plain(),
  'ok-year-only': plain({ jobs: jobHtml(jobs, d => d.replace(/[A-Z][a-z]{2} (?=\d)/g, '')) }),
  'ok-numeric-dates': plain({ jobs: jobHtml([[...jobs[0].slice(0, 2), '08/2022 – Present', jobs[0][3]], [...jobs[1].slice(0, 2), '06/2019 – 07/2022', jobs[1][3]]]) }),
  'ok-about-me': plain({ hs: 'About Me', h: 'Work History' }),
  'ok-skill-rows': plain({ skills: `<table>${[['Languages', 'Go, Python, JavaScript, SQL'], ['Backend', 'Node.js, PostgreSQL, Redis'], ['Cloud', 'AWS, Docker, Kubernetes'], ['Frontend', 'React, HTML, CSS'], ['Testing', 'Jest, PyTest, Postman'], ['Other', 'Git, Linux, Agile']].map(([a, b]) => `<tr><td style="width:130pt"><b>${a}</b></td><td>${b}</td></tr>`).join('')}</table>` }),
  'ok-white-on-dark': plain({ before: '<div style="background:#12324a;color:#fff;padding:8pt;-webkit-print-color-adjust:exact;print-color-adjust:exact">Open to backend roles in Pune and Bengaluru, and to remote work</div>' }),
  'ok-dates-left': plain({ jobs: jobs.map(([t, c, d, b]) => `<div style="display:flex"><span style="width:120pt">${d}</span><b>${t}</b></div><p>${c}</p><ul>${b.map(x => `<li>${x}</li>`).join('')}</ul>`).join('') }),
  // Files with one known fault each.
  'bad-columns-ordered': `<style>${css}.g{display:grid;grid-template-columns:150pt 1fr;gap:24pt}</style><div class=g><div>${sideParts}</div><div>${mainParts}</div></div>`,
  'bad-columns-mixed': interleaved(),
  'bad-hidden': plain({ after: '<p style="color:#fff">Java Spring Boot Hibernate Kafka Angular Terraform Ansible Jenkins microservices team lead</p>' }),
  'bad-spaced': plain({ css: 'h2{letter-spacing:9pt;text-transform:uppercase}' }),
  'bad-no-contact': plain({ contact: 'Pune, India' }),
  'bad-no-dates': plain({ jobs: jobHtml(jobs, () => '') }),
  'bad-email-link': plain({ contact: contact.replace('asha.verma@example.org', '<a href="mailto:asha.verma@example.org">easha.verma@example.org</a>') }),
  'bad-contact-bottom': plain({ contact: 'Pune, India', after: `<p>${contact.replace('Pune, India | ', '')}</p>` }),
  'bad-writing': plain({
    hs: 'Profile', skills: 'Python, Excel, SQL',
    jobs: jobHtml([['Project Coordinator', 'Fabrikam Services', 'Mar 2021 – Present', ['Responsible for managment of weekly reports and the team calendar', 'Worked on client onboarding with the the sales team', 'I helped my manager prepare slides for meetings', 'Responsible for vendor invoices and follow ups', 'Responsible for being a go-getter and a team player in a fast-paced environment']], ['Office Assistant', 'Adatum', '04/2018 – 02/2021', ['Manage the front desk and visitor records', 'Handled phone calls and incoming post for the office']]]),
  }),
  'bad-template': plain({ edu: edu('[Start Year] – [End Year]') + '<p>GPA: X.XX</p>' }),
};

// Layouts first used as an unseen check, then kept.
const li2=a=>`<ul>${a.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const b1=['Managed a portfolio of 60 retail accounts worth $4 million a year','Raised renewal rate from 71% to 88% by starting quarterly reviews','Trained 5 new account managers on Salesforce'], b2=['Opened 25 new accounts in the first year','Prepared weekly sales forecasts in Excel for the regional director'];
const serif='body{font:10.5pt/1.45 Georgia;margin:0}h1{font-size:24pt;margin:0}h2{font-size:12pt;margin:12pt 0 4pt}ul{margin:2pt 0;padding-left:15pt}p{margin:1pt 0}@page{size:Letter;margin:15mm}';
const job2=(t,c,d,b)=>`<p><b>${t}</b></p><p><i>${c}</i> | ${d}</p>${li2(b)}`;
const jobs2=job2('Account Manager','Litware Inc','March 2020 - Present',b1)+job2('Sales Associate','Proseware Ltd','June 2017 - February 2020',b2);
const ct='Austin, TX | (512) 555-0147 | daniel.reyes@example.com';
const edu2='<p><b>Bachelor of Business Administration</b>, University of Texas, 2017</p>';
const layouts={
 'layout-right-sidebar':`<style>${serif}.g{display:grid;grid-template-columns:1fr 160pt;gap:20pt}</style><h1>Daniel Reyes</h1><p>${ct}</p><div class=g><div><h2>Experience</h2>${jobs2}</div><div><h2>Skills</h2>${li2(['Salesforce','Negotiation','Excel','Forecasting','HubSpot'])}<h2>Education</h2><p>Bachelor of Business Administration</p><p>University of Texas</p><p>2017</p><h2>Languages</h2><p>English, Spanish</p></div></div>`,
 'layout-centered-serif':`<style>${serif}h1,h2,.c{text-align:center}h2{text-transform:uppercase;letter-spacing:1.2pt}</style><h1>Daniel Reyes</h1><p class=c>${ct}</p><h2>Professional Experience</h2>${jobs2}<h2>Education</h2>${edu2}<h2>Core Competencies</h2><p>Salesforce, Negotiation, Excel, Forecasting, HubSpot</p>`,
 'layout-skill-grid3':`<style>${serif}.k{columns:3}</style><h1>Daniel Reyes</h1><p>${ct}</p><h2>Skills</h2><ul class=k>${['Salesforce','Negotiation','Excel','Forecasting','HubSpot','Account Management','Lead Generation','Cold Calling','CRM','Budgeting','Market Research','Customer Service'].map(x=>`<li>${x}</li>`).join('')}</ul><h2>Work Experience</h2>${jobs2}<h2>Education</h2>${edu2}`,
 'layout-two-pages':`<style>${serif}</style><h1>Daniel Reyes</h1><p>${ct}</p><h2>Experience</h2>${jobs2}${job2('Store Supervisor','Tailspin Toys','May 2014 - May 2017',[...b2,...b1].map(x=>x+' during the holiday season'))}${job2('Cashier','Wingtip Co','June 2012 - April 2014',Array(16).fill('Served 120 customers a day at the main checkout and balanced the till'))}<h2>Education</h2>${edu2}<h2>Skills</h2><p>Salesforce, Excel</p>`,
 'layout-dates-right-loc':`<style>${serif}.r{display:flex;justify-content:space-between}</style><h1>Daniel Reyes</h1><p>${ct}</p><h2>Experience</h2>${[['Litware Inc','Austin, TX','Account Manager','Mar 2020 – Present',b1],['Proseware Ltd','Dallas, TX','Sales Associate','Jun 2017 – Feb 2020',b2]].map(([c,l,t,d,b])=>`<div class=r><b>${c}</b><span>${l}</span></div><div class=r><i>${t}</i><i>${d}</i></div>${li2(b)}`).join('')}<h2>Education</h2>${edu2}<h2>Skills</h2><p>Salesforce, Excel, Negotiation</p>`,
 'layout-dark-sidebar':`<style>${serif}@page{margin:0}.g{display:grid;grid-template-columns:200pt 1fr;min-height:270mm}.s{background:#21364a;color:#fff;padding:24pt 18pt;-webkit-print-color-adjust:exact}.m{padding:24pt}</style><div class=g><div class=s><h1>Daniel Reyes</h1><h2>Contact</h2><p>(512) 555-0147</p><p>daniel.reyes@example.com</p><p>Austin, TX</p><h2>Skills</h2><p>Salesforce</p><p>Negotiation</p><p>Excel</p><p>HubSpot</p></div><div class=m><h2>Experience</h2>${jobs2}<h2>Education</h2>${edu2}</div></div>`,
 'layout-all-caps-names':`<style>${serif}</style><h1>DANIEL REYES</h1><p>Account Manager</p><p>Phone: 512.555.0147 &nbsp; Email: daniel.reyes@example.com</p><h2>CAREER HISTORY</h2>${jobs2}<h2>QUALIFICATIONS</h2>${edu2}<h2>TOOLS</h2><p>Salesforce, Excel</p>`,
};
Object.assign(pages, layouts);

// A scan: text drawn into a picture.
const cv = createCanvas(1240, 1754), g = cv.getContext('2d');
g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754); g.fillStyle = '#111'; g.font = '28px Arial';
['Asha Verma', contact, '', 'EXPERIENCE', ...jobs.flatMap(j => [j[0] + '  ' + j[2], j[1], ...j[3]])].forEach((t, i) => g.fillText(t, 90, 120 + i * 60));
pages['bad-scan'] = `<style>@page{size:A4;margin:0}body{margin:0}</style><img style="width:210mm;height:296mm" src="data:image/png;base64,${cv.toBuffer('image/png').toString('base64')}">`;

fs.mkdirSync(out, { recursive: true });
for (const [name, html] of Object.entries(pages)) {
  const file = path.join(work, name + '.html');
  fs.writeFileSync(file, `<!doctype html><meta charset=utf-8><title>${name}</title>${html}`);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(work, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${path.join(out, name + '.pdf')}`, 'file://' + file], { stdio: 'ignore' });
}

// --- Word files
const x = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const p = (t, o = {}) => `<w:p><w:pPr>${o.list ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}</w:pPr><w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.white ? '<w:color w:val="FFFFFF"/>' : ''}<w:sz w:val="${o.sz ?? 21}"/></w:rPr>${t.split('\t').map(s => `<w:t xml:space="preserve">${x(s)}</w:t>`).join('<w:tab/>')}</w:r></w:p>`;
const head = [p('Asha Verma', { b: 1, sz: 40 }), p(contact)].join('');
const jobsX = jobs.map(([t, c, d, b]) => p(`${t}\t${d}`, { b: 1 }) + p(c) + b.map(s => p(s, { list: 1 })).join('')).join('');
const bodyX = p('Experience', { b: 1, sz: 26 }) + jobsX;
const eduX = p('Education', { b: 1, sz: 26 }) + p('Bachelor of Technology in Computer Science\t2015 – 2019') + p('Pune Institute of Technology');
const skX = p('Skills', { b: 1, sz: 26 }) + p(skills);
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const docx = (name, body, header) => {
  const files = {
    '[Content_Types].xml': `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0"?><w:document ${NS}><w:body>${body}<w:sectPr/></w:body></w:document>`,
  };
  if (header) files['word/header1.xml'] = `<?xml version="1.0"?><w:hdr ${NS}>${header}</w:hdr>`;
  fs.writeFileSync(path.join(out, name + '.docx'), zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
};
docx('ok-word', head + bodyX + eduX + skX);
docx('ok-word-header-repeat', head + bodyX + eduX + skX, p('Asha Verma'));
docx('bad-word-header', bodyX + eduX + skX, head);
docx('bad-word-textbox', head + bodyX + eduX + `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><wps:txbx><w:txbxContent>${skX}</w:txbxContent></wps:txbx></mc:Choice><mc:Fallback><w:txbxContent>${skX}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p>`);
docx('bad-word-table', head + `<w:tbl><w:tr><w:tc>${skX}${eduX}${p('Languages', { b: 1 })}${p('English, Hindi, Marathi')}</w:tc><w:tc>${bodyX}</w:tc></w:tr></w:tbl>`);
docx('bad-word-hidden', head + bodyX + eduX + skX + p('Java Spring Boot Kafka Angular Terraform Jenkins', { white: 1 }));
fs.rmSync(work, { recursive: true, force: true });
console.log(fs.readdirSync(out).length, 'fixtures written');
