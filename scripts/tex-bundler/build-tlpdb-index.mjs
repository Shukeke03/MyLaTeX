#!/usr/bin/env node
/**
 * Parses a TeX Live `texlive.tlpdb` file and outputs a compact gzipped TSV index
 * mapping every TeX runtime file (e.g. `siunitx.sty`, `IEEEtran.cls`, `gbt7714.bst`)
 * to its owning TeX Live package name and short description.
 *
 * Output format (UTF-8 TSV, gzipped):
 *   <filename>\t<package>\t<shortdesc>
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const defaultCandidates = [
  process.argv[2],
  '/usr/local/texlive/2026/tlpkg/texlive.tlpdb',
  '/usr/local/texlive/2025/tlpkg/texlive.tlpdb',
  '/usr/local/texlive/2024/tlpkg/texlive.tlpdb',
].filter(Boolean);

const tlpdbPath = defaultCandidates.find((p) => fs.existsSync(p));
if (!tlpdbPath) {
  console.error('Could not find texlive.tlpdb. Pass path as first argument.');
  process.exit(1);
}

const outPath =
  process.argv[3] ||
  path.join(repoRoot, 'apps', 'desktop', 'src-tauri', 'resources', 'tlpdb-index.tsv.gz');

const INDEXED_EXTS = new Set([
  '.sty',
  '.cls',
  '.clo',
  '.def',
  '.cfg',
  '.bst',
  '.bbx',
  '.cbx',
  '.lbx',
  '.fd',
  '.tex',
  '.ltx',
  '.mkii',
  '.mkiv',
  '.lua',
  '.otf',
  '.ttf',
]);

console.log(`[tlpdb-index] Reading ${tlpdbPath}...`);
const raw = fs.readFileSync(tlpdbPath, 'utf8');
const blocks = raw.split(/\n\n+/);

// Map filename -> { pkg, desc } (prefer shorter / primary package name)
const fileMap = new Map();
let pkgCount = 0;

for (const block of blocks) {
  const lines = block.split('\n');
  let pkgName = '';
  let shortDesc = '';
  let inRunfiles = false;

  for (const line of lines) {
    if (line.startsWith('name ')) {
      pkgName = line.slice(5).trim();
      inRunfiles = false;
    } else if (line.startsWith('shortdesc ')) {
      shortDesc = line.slice(10).trim().replace(/\t/g, ' ');
      inRunfiles = false;
    } else if (line.startsWith('runfiles ')) {
      inRunfiles = true;
    } else if (inRunfiles && line.startsWith(' ')) {
      const rel = line.trim();
      if (!rel.startsWith('texmf-dist/')) continue;
      const base = path.posix.basename(rel);
      const ext = path.posix.extname(base).toLowerCase();
      if (!INDEXED_EXTS.has(ext)) continue;
      // Skip doc/source or giant font metric noise unless key
      if (rel.includes('/doc/') || rel.includes('/source/')) continue;

      if (!fileMap.has(base)) {
        fileMap.set(base, { pkg: pkgName, desc: shortDesc });
      }
    } else if (!line.startsWith(' ')) {
      inRunfiles = false;
    }
  }
  if (pkgName && !pkgName.includes('.')) {
    pkgCount++;
  }
}

const sortedKeys = Array.from(fileMap.keys()).sort();
const tsvLines = sortedKeys.map((file) => {
  const { pkg, desc } = fileMap.get(file);
  return `${file}\t${pkg}\t${desc}`;
});
const tsv = tsvLines.join('\n') + '\n';
const gz = zlib.gzipSync(Buffer.from(tsv, 'utf8'), { level: 9 });

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, gz);

console.log(
  `[tlpdb-index] Indexed ${sortedKeys.length} TeX files across ${pkgCount} packages -> ${outPath} (${(
    gz.length / 1024
  ).toFixed(1)} KB gzipped)`
);
