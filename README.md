# Resume Checker

Shows what hiring software reads in a resume, how well it fits a job, and what to fix. Free, no account, and the file never leaves your computer.

**Live:** https://resume-checker-henna-three.vercel.app (updates on every push to `main`)

## Run it

Double-click `Start Resume Checker.command` in this folder, or:

```bash
node serve.js      # then open http://127.0.0.1:4545
```

It needs Node.js and nothing else. `npm install` is only for the tests.

## What it does

| Area | Features |
|---|---|
| Reading | PDF, Word and text files. Page view next to the text as two simple parsers see it. Fields an application form would be filled with, and which of them survive. |
| File faults | Scans, locked files, size, mixed columns, layout tables, text boxes, details only in Word headers, hidden or tiny text, unknown symbols, lost letters, spaced letters, missing contact details, sections and dates. |
| Job match | Required, duty and optional skills. "One of Java, Go or Python" counts as one request. Job title, years, degree, soft skills, unknown names, questions that can end an application, and a recruiter search. |
| Writing | Numbers, weak openings, repetition, long bullets, tense, empty phrases, first person, common misspellings, left-over template text. |
| Tools | Edit and re-score, compare two files (also a LinkedIn PDF), one-column Word copy, history, printable report, hiring system from a job link, optional rewrites with your own Gemini key. |

## How it avoids false alarms

1. Only things measured in the file cost points, and the proof is shown.
2. Anything uncertain goes under "Check yourself" and costs nothing.
3. Any finding or keyword can be dismissed, and the score updates.
4. Same file, same score. No AI is used in scoring.

Known mistakes of other checkers are kept as tests: normal dates called wrong, year-only dates called wrong, skill rows called tables, "About Me" read as no summary, "go-getter" counted as the Go language.

## Score

- **Readable** starts at 100 and loses points for each measured fault.
- **Job match**: hard skills 60, title 13, years 10, education 9, soft skills 4, other names 4. Parts the advert does not mention are left out. With fewer than 3 skills in the advert there is no score.
- **Overall**: 35 readable, 45 match, 20 writing. Without a job: 60 readable, 40 writing. Never more than 10 above readable.

The weights are our choice. No employer uses this score, and no checker can give a real "ATS score", because every system differs.

## Tests

```bash
npm install
npm test
node tests/make-fixtures.mjs   # rebuild the sample files, needs Google Chrome
```

The samples are made-up resumes whose faults are known in advance, so the tests catch both misses and false alarms. They were written by the same author as the checker, so passing them is not proof that it is right on every resume.

## Limits

- English resumes only. Scans are detected, not read.
- The two simple readers stand in for real systems. They are not copies of Workday, Greenhouse or any other product.
- The skill list is broad but not complete. Unknown names in an advert are shown separately.
- Spelling covers common mistakes only.

## Sources

- Parser quality codes: [Textkernel](https://developer.textkernel.com/tx-platform/v10/resume-parser/overview/parser-output), [RChilli](https://docs.rchilli.com/kc/c_Rchilli_resume_parser_resume_quality.html)
- Failed parses and the 2.5 MB limit: [Greenhouse](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)
- Columns: [Textkernel](https://textkernel.com/learn-support/blog/improving-extraction-from-column-resumes)
- Matching: [Workday](https://doc.workday.com/admin-guide/en-us/human-capital-management/recruiting/candidates/candidate-skills-match/bmj1604095304483.html), [Oracle](https://docs.oracle.com/en/cloud/saas/talent-management/faush/understand-suggested-candidates.html), [Jobscan](https://www.jobscan.co/jobscan-tutorial)
- Survey of 25 US recruiters: [Enhancv](https://enhancv.com/blog/does-ats-reject-resumes/)
- Mistakes other checkers make: [ATS Verification](https://atsverification.com/blog/ats-checker-test-2026/), [ATS Resume Checker](https://atsresumechecker.app/ats-resume-checker-test) (both sell or run a checker)
- Parsing method: [OpenResume](https://www.open-resume.com/resume-parser)

Bundled: PDF.js (Apache 2.0), fflate (MIT), Hanken Grotesk (OFL).
