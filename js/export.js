// Rebuilds the resume as a plain one-column Word file from the text we read.
import { zipSync, strToU8 } from '../vendor/fflate.js';
import { BULLET_START, findRange, startsEntry } from './parse.js';
const x = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uE000-\uF8FF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (t, o = {}) => `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${o.b ? '<w:b/>' : ''}<w:sz w:val="${o.sz ?? 21}"/></w:rPr>${t.split('\t').map(s => `<w:t xml:space="preserve">${x(s)}</w:t>`).join('<w:tab/>')}</w:r>`;
const para = (t, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.list ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${t.includes('\t') ? '<w:tabs><w:tab w:val="right" w:pos="9920"/></w:tabs>' : ''}<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 40}"/></w:pPr>${run(t, o)}</w:p>`;
const TITLES = { experience: 'Experience', education: 'Education', skills: 'Skills', summary: 'Summary', projects: 'Projects', certifications: 'Certifications', achievements: 'Achievements', activities: 'Activities', languages: 'Languages', publications: 'Publications', interests: 'Interests' };
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';

export function cleanBlocks(resume) {
  const blocks = [];
  const contact = [resume.email, resume.phone, resume.location, ...resume.urls].filter(Boolean);
  if (resume.name) blocks.push({ t: resume.name, kind: 'name' });
  if (contact.length) blocks.push({ t: [...new Set(contact)].join(' | '), kind: 'contact' });
  const known = [resume.name, ...contact].filter(Boolean);
  const leftover = t => known.reduce((s, k) => s.replace(k, ''), t).replace(/\b(?:e-?mail|phone|mobile|tel|address|location)\b\s*:?/gi, '').replace(/[\s|,•·:;()\-–—\uE000-\uF8FF]/g, '');
  const push = lines => {
    for (const [k, l] of lines.entries()) {
      const prev = blocks.at(-1);
      if (BULLET_START.test(l.text)) blocks.push({ t: l.text.replace(BULLET_START, '').trim(), kind: 'bullet', open: true });
      else if (prev?.open && !l.bold && l.parts.length === 1 && !findRange(l.text) && !startsEntry(lines, k)) prev.t += ' ' + l.text;
      else blocks.push({ t: l.text, kind: l.bold ? 'bold' : 'text' });
    }
  };
  const order = ['top', 'summary', 'experience', 'projects', 'education', 'skills'];
  const rank = s => { const i = order.indexOf(s.type); return i < 0 ? order.length : i; };
  const sorted = resume.sections.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(o => o.s);
  for (const s of sorted) {
    let lines = s.lines;
    if (s.type === 'top' || s.type === 'contact') { lines = lines.filter(l => leftover(l.text).length > 2); if (!lines.length) continue; }
    else if (s.title) blocks.push({ t: TITLES[s.type] ?? s.title, kind: 'heading' });
    push(lines);
  }
  return blocks;
}

export function cleanDocx(resume) {
  const body = cleanBlocks(resume).map(b => ({
    name: () => para(b.t, { b: 1, sz: 36, after: 20 }), contact: () => para(b.t, { after: 80 }),
    heading: () => para(b.t, { b: 1, sz: 25, before: 200, after: 60, style: 'Heading1' }), bullet: () => para(b.t, { list: 1 }),
    bold: () => para(b.t, { b: 1, before: 80 }), text: () => para(b.t),
  })[b.kind]()).join('');
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/></Relationships>`,
    'word/styles.xml': `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`,
    'word/numbering.xml': `<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="990" w:bottom="900" w:left="990" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
