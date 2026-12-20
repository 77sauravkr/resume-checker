// Which hiring system a job link belongs to. Facts are listed only where the vendor has published them.
const DOC = {
  greenhouse: 'https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse',
  workday: 'https://doc.workday.com/admin-guide/en-us/human-capital-management/recruiting/candidates/candidate-skills-match/bmj1604095304483.html',
  oracle: 'https://docs.oracle.com/en/cloud/saas/talent-management/faush/understand-suggested-candidates.html',
  dayforce: 'https://help.dayforce.com/r/documents/Recruiting-Guide/How-Candidate-Grades-Are-Determined',
};
const LIST = [
  ['Greenhouse', /greenhouse\.io|gh_jid=/i, ['Cannot parse files over 2.5 MB.', 'Names these as causes of failed parsing: columns, tables, text boxes, details in headers or footers, pictures, and spaces between letters.', 'A failed parse does not reject you. The file is attached and someone fills the fields by hand.'], DOC.greenhouse],
  ['Workday', /myworkdayjobs\.com|myworkday\.com|workday/i, ['Employers can turn on a skills match that labels applicants Strong, Good, Fair or Low.', 'Required skills count for more. Years of experience and how recent a skill is are not considered.', 'Reads DOC, DOCX, HTML, PDF, RTF and TXT.', 'You usually get to correct the filled-in fields before you submit. Always check them.'], DOC.workday],
  ['Oracle Recruiting', /oraclecloud\.com|taleo\.net|oracle/i, ['Can rate applicants from 0 to 3 stars on four things: profile, education, experience and skills.', 'Compares your job titles and descriptions with the title and description of the job.'], DOC.oracle],
  ['Dayforce', /dayforce|ceridian/i, ['Can give outside applicants a grade from job description match, total work history and similar roles.'], DOC.dayforce],
  ['Lever', /lever\.co/i], ['Ashby', /ashbyhq\.com/i], ['iCIMS', /icims\.com/i], ['SmartRecruiters', /smartrecruiters\.com/i], ['SAP SuccessFactors', /successfactors|jobs\.sap/i], ['Workable', /workable\.com/i], ['BambooHR', /bamboohr\.com/i], ['Jobvite', /jobvite\.com/i], ['Zoho Recruit', /zohorecruit/i], ['Darwinbox', /darwinbox/i], ['Keka', /keka\.com/i], ['Freshteam', /freshteam\.com/i], ['Teamtailor', /teamtailor/i], ['Recruitee', /recruitee\.com/i], ['Eightfold', /eightfold\.ai/i], ['Phenom', /phenom/i], ['ADP', /adp\.com/i], ['UKG', /ultipro|ukg\./i], ['Avature', /avature\.net/i],
];
export function detectAts(link) {
  const url = link.trim();
  if (!url) return null;
  if (/linkedin\.com|naukri\.com|indeed\.|foundit|glassdoor|instahyre|wellfound|monster\./i.test(url)) return { name: null, note: 'This is a job board. Open the employer\'s own "Apply" page and paste that link to see which system they use.' };
  const hit = LIST.find(([, re]) => re.test(url));
  if (!hit) return { name: null, note: 'We do not recognise this link. Many large employers run their own pages, so follow the general advice.' };
  return { name: hit[0], facts: hit[2] ?? [], source: hit[3] ?? null, note: hit[2] ? null : `We found no public page from ${hit[0]} on how it reads resumes, so we will not guess. One column and plain headings are safe everywhere.` };
}
