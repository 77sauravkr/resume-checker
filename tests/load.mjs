import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from '../vendor/pdf.min.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { readPdf } from '../js/read-pdf.js';
import { readDocx, readText } from '../js/read-docx.js';
import { checkResume } from '../js/check.js';
const root = path.join(import.meta.dirname, '..');
pdfjs.GlobalWorkerOptions.workerSrc = path.join(root, 'vendor/pdf.worker.min.mjs');
export const env = { pdfjs, makeCanvas: createCanvas, options: { standardFontDataUrl: path.join(root, 'vendor/standard_fonts/') } };
export async function load(file) {
  const bytes = new Uint8Array(fs.readFileSync(file));
  return /\.docx$/.test(file) ? readDocx(bytes) : /\.txt$/.test(file) ? readText(String(Buffer.from(bytes))) : readPdf(bytes, env);
}
export async function check(name, opts = {}) {
  const file = path.join(root, 'tests/fixtures', name);
  return checkResume(await load(file), { file: { name, size: fs.statSync(file).size }, ...opts });
}
