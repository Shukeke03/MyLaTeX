export type ColAlign = 'l' | 'c' | 'r';

export interface ParsedLatexTable {
  rows: string[][];
  alignments: ColAlign[];
  booktabs: boolean;
  wrapInTableEnv: boolean;
  caption: string;
  label: string;
  placement: string;
}

export function createDefaultTable(): ParsedLatexTable {
  return {
    rows: [
      ['方法 / 模型', '准确率 (%)', '耗时 (ms)'],
      ['Baseline', '84.2', '12.4'],
      ['\\textbf{Ours}', '\\textbf{91.6}', '\\textbf{8.1}'],
    ],
    alignments: ['l', 'c', 'c'],
    booktabs: true,
    wrapInTableEnv: true,
    caption: '不同方法在测试集上的性能对比',
    label: 'tab:comparison',
    placement: 'htbp',
  };
}

/**
 * Splits a LaTeX table row by unescaped `&`.
 */
function splitCells(row: string): string[] {
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '&' && (i === 0 || row[i - 1] !== '\\')) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Parses an existing LaTeX `\begin{table}...\begin{tabular}{...}...\end{tabular}...\end{table}`
 * or standalone `\begin{tabular}` into an editable 2D table model.
 */
export function parseLatexTable(tex: string): ParsedLatexTable {
  const wrapInTableEnv = /\\begin\{table\*?\}/.test(tex);
  const placeMatch = tex.match(/\\begin\{table\*?\}\[([^\]]+)\]/);
  const captionMatch = tex.match(/\\caption\{([\s\S]*?)\}/);
  const labelMatch = tex.match(/\\label\{([^}]+)\}/);
  const booktabs = /\\(toprule|midrule|bottomrule)/.test(tex);

  const tabMatch = tex.match(/\\begin\{tabular\}\{([^}]+)\}([\s\S]*?)\\end\{tabular\}/);
  if (!tabMatch) {
    return createDefaultTable();
  }

  const colSpecRaw = tabMatch[1];
  const alignments: ColAlign[] = [];
  for (const ch of colSpecRaw) {
    if (ch === 'l' || ch === 'c' || ch === 'r') {
      alignments.push(ch);
    } else if (ch === 'p' || ch === 'm' || ch === 'b' || ch === 'X') {
      alignments.push('l');
    }
  }

  // Strip rule commands & comments before splitting rows by `\\`
  const body = tabMatch[2]
    .replace(/%[^\n]*/g, '')
    .replace(/\\(toprule|midrule|bottomrule|hline|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\})/g, '')
    .trim();

  const rawRows = body
    .split(/\\\\(?:\[[^\]]*\])?/)
    .map((r) => r.trim())
    .filter((r) => r.length > 0);

  let rows = rawRows.map(splitCells);
  const colCount = Math.max(
    alignments.length,
    rows.reduce((max, r) => Math.max(max, r.length), 0),
    2
  );

  while (alignments.length < colCount) alignments.push('c');
  rows = rows.map((r) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return padded.slice(0, colCount);
  });

  if (rows.length === 0) {
    return createDefaultTable();
  }

  return {
    rows,
    alignments,
    booktabs,
    wrapInTableEnv,
    caption: captionMatch ? captionMatch[1].trim() : '',
    label: labelMatch ? labelMatch[1].trim() : '',
    placement: placeMatch ? placeMatch[1].trim() : 'htbp',
  };
}

/**
 * Serializes the visual grid back into clean, publication-grade LaTeX code.
 */
export function serializeLatexTable(table: ParsedLatexTable): string {
  const colCount = Math.max(1, table.alignments.length);
  const spec = table.booktabs
    ? `@{}${table.alignments.join('')}@{}`
    : `|${table.alignments.join('|')}|`;

  const lines: string[] = [];
  if (table.wrapInTableEnv) {
    lines.push(`\\begin{table}[${table.placement || 'htbp'}]`);
    lines.push('  \\centering');
    if (table.caption.trim()) {
      lines.push(`  \\caption{${table.caption.trim()}}`);
    }
    if (table.label.trim()) {
      lines.push(`  \\label{${table.label.trim()}}`);
    }
  }

  const indent = table.wrapInTableEnv ? '  ' : '';
  lines.push(`${indent}\\begin{tabular}{${spec}}`);
  lines.push(`${indent}  ${table.booktabs ? '\\toprule' : '\\hline'}`);

  table.rows.forEach((row, idx) => {
    const normalized = Array.from({ length: colCount }, (_, c) => (row[c] ?? '').trim());
    lines.push(`${indent}  ${normalized.join(' & ')} \\\\`);
    if (idx === 0 && table.rows.length > 1) {
      lines.push(`${indent}  ${table.booktabs ? '\\midrule' : '\\hline'}`);
    } else if (!table.booktabs && idx < table.rows.length - 1) {
      lines.push(`${indent}  \\hline`);
    }
  });

  lines.push(`${indent}  ${table.booktabs ? '\\bottomrule' : '\\hline'}`);
  lines.push(`${indent}\\end{tabular}`);
  if (table.wrapInTableEnv) {
    lines.push('\\end{table}');
  }

  return lines.join('\n');
}

/**
 * Parses clipboard text pasted from Excel / Numbers / Google Sheets (TSV) or CSV into a 2D grid.
 */
export function parseSpreadsheetPaste(text: string): string[][] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const isTsv = lines.some((l) => l.includes('\t'));
  const rawRows = lines.map((line) =>
    isTsv
      ? line.split('\t').map((c) => c.trim())
      : line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))
  );

  const maxCols = Math.max(...rawRows.map((r) => r.length), 1);
  return rawRows.map((r) => {
    const out = [...r];
    while (out.length < maxCols) out.push('');
    return out;
  });
}

/**
 * Finds the `\begin{table}...\end{table}` or `\begin{tabular}...\end{tabular}` surrounding `cursorLine` (1-based).
 */
export function findTableAtLine(
  source: string,
  cursorLine: number
): { startLine: number; endLine: number; raw: string } | null {
  const lines = source.split('\n');
  for (const env of ['table', 'table*', 'tabular']) {
    const openTok = `\\begin{${env}}`;
    const closeTok = `\\end{${env}}`;
    let depth = 0;
    let startIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(openTok)) {
        if (depth === 0) startIdx = i;
        depth++;
      }
      if (lines[i].includes(closeTok) && depth > 0) {
        depth--;
        if (depth === 0 && startIdx >= 0) {
          const sLine = startIdx + 1;
          const eLine = i + 1;
          if (cursorLine >= sLine && cursorLine <= eLine) {
            return {
              startLine: sLine,
              endLine: eLine,
              raw: lines.slice(startIdx, i + 1).join('\n'),
            };
          }
          startIdx = -1;
        }
      }
    }
  }
  return null;
}
