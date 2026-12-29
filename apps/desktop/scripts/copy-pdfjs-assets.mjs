import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pdfjsRoot = path.join(rootDir, 'node_modules', 'pdfjs-dist');
const outDir = path.join(rootDir, 'public', 'pdfjs');

function copyDirIfExists(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

copyDirIfExists(path.join(pdfjsRoot, 'cmaps'), path.join(outDir, 'cmaps'));
copyDirIfExists(path.join(pdfjsRoot, 'standard_fonts'), path.join(outDir, 'standard_fonts'));
console.log('[copy-pdfjs-assets] Copied offline PDF.js cmaps & standard_fonts to public/pdfjs');
