export type LatexBlockKind =
  | 'preamble'
  | 'titleblock'
  | 'heading'
  | 'math'
  | 'table'
  | 'figure'
  | 'list'
  | 'paragraph'
  | 'raw-env';

export interface LatexDocBlock {
  id: string;
  kind: LatexBlockKind;
  startLine: number; // 1-based inclusive
  endLine: number;   // 1-based inclusive
  raw: string;
  // Optional parsed metadata for rich rendering
  level?: number;
  command?: string;
  title?: string;
  envName?: string;
  mathExpr?: string;
  label?: string;
  caption?: string;
  imagePath?: string;
  listOrdered?: boolean;
  listItems?: string[];
  meta?: {
    docClass?: string;
    docTitle?: string;
    docAuthor?: string;
    packages?: string[];
  };
}

const HEADING_RE =
  /^\\(part|chapter|section|subsection|subsubsection)(\*?)(?:\[[^\]]*\])?\{(.+)\}\s*$/;
const BEGIN_ENV_RE = /^\\begin\{([a-zA-Z0-9*]+)\}/;

const MATH_ENVS = new Set([
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'flalign',
  'flalign*',
  'eqnarray',
  'eqnarray*',
]);

function extractBalancedArg(src: string, command: string): string | undefined {
  const token = `${command}{`;
  const idx = src.indexOf(token);
  if (idx < 0) return undefined;
  let pos = idx + token.length;
  let depth = 1;
  let out = '';
  while (pos < src.length && depth > 0) {
    const ch = src[pos];
    if (ch === '{' && src[pos - 1] !== '\\') {
      depth++;
      out += ch;
    } else if (ch === '}' && src[pos - 1] !== '\\') {
      depth--;
      if (depth > 0) out += ch;
    } else {
      out += ch;
    }
    pos++;
  }
  return out.trim();
}

function extractLabel(text: string): string | undefined {
  const m = text.match(/\\label\{([^}]+)\}/);
  return m ? m[1].trim() : undefined;
}

function extractCaption(text: string): string | undefined {
  const balanced = extractBalancedArg(text, '\\caption');
  if (balanced) return balanced;
  const m = text.match(/\\caption(?:\[[^\]]*\])?\{([\s\S]*?)\}/);
  return m ? m[1].trim() : undefined;
}

/**
 * Losslessly segments a LaTeX `.tex` document into ordered blocks carrying exact
 * 1-based `[startLine, endLine]` ranges. Editing any block splices ONLY its own lines,
 * preserving 100% of untouched comments, macros, preamble directives, and formatting!
 */
export function parseLatexBlocks(source: string): LatexDocBlock[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: LatexDocBlock[] = [];

  // 1. Detect `\begin{document}` so preamble stays neatly collapsible & untouched
  const beginDocIdx = lines.findIndex((l) => l.trim().startsWith('\\begin{document}'));
  let i = 0;

  if (beginDocIdx >= 0) {
    const preRaw = lines.slice(0, beginDocIdx + 1).join('\n');
    const docClass = preRaw.match(/\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}/)?.[1];
    const docTitle = extractBalancedArg(preRaw, '\\title');
    const docAuthor = extractBalancedArg(preRaw, '\\author');
    const packages = Array.from(preRaw.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]+)\}/g))
      .flatMap((m) => m[1].split(',').map((s) => s.trim()))
      .filter(Boolean);

    blocks.push({
      id: `preamble-1`,
      kind: 'preamble',
      startLine: 1,
      endLine: beginDocIdx + 1,
      raw: preRaw,
      meta: { docClass, docTitle, docAuthor, packages },
    });
    i = beginDocIdx + 1;
  }

  const endDocIdx = lines.findIndex((l, idx) => idx >= i && l.trim().startsWith('\\end{document}'));
  const bodyLimit = endDocIdx >= 0 ? endDocIdx : lines.length;

  while (i < bodyLimit) {
    const trimmed = lines[i].trim();

    // Skip blank separator lines
    if (trimmed === '') {
      i++;
      continue;
    }

    // Pure comment lines or `\maketitle` / bibliography directives
    if (trimmed === '\\maketitle' || trimmed.startsWith('\\bibliographystyle') || trimmed.startsWith('\\bibliography') || trimmed.startsWith('\\printbibliography') || trimmed.startsWith('\\tableofcontents')) {
      blocks.push({
        id: `raw-${i + 1}`,
        kind: trimmed === '\\maketitle' ? 'titleblock' : 'raw-env',
        startLine: i + 1,
        endLine: i + 1,
        raw: lines[i],
        envName: trimmed.replace(/^\\/, '').split('{')[0],
      });
      i++;
      continue;
    }

    // Standalone comment block
    if (trimmed.startsWith('%')) {
      const start = i;
      while (i < bodyLimit && lines[i].trim().startsWith('%')) {
        i++;
      }
      blocks.push({
        id: `comment-${start + 1}`,
        kind: 'raw-env',
        startLine: start + 1,
        endLine: i,
        raw: lines.slice(start, i).join('\n'),
        envName: 'comment',
      });
      continue;
    }

    // Headings (`\section{...}` etc.)
    const headMatch = trimmed.match(HEADING_RE);
    if (headMatch) {
      const cmd = headMatch[1];
      const level =
        cmd === 'part' ? 0 : cmd === 'chapter' ? 1 : cmd === 'section' ? 2 : cmd === 'subsection' ? 3 : 4;
      let endIdx = i;
      let label: string | undefined;
      // Attach immediately following `\label{...}` line if present
      if (i + 1 < bodyLimit && /^\\label\{[^}]+\}\s*$/.test(lines[i + 1].trim())) {
        label = extractLabel(lines[i + 1]);
        endIdx = i + 1;
      }
      blocks.push({
        id: `head-${i + 1}`,
        kind: 'heading',
        startLine: i + 1,
        endLine: endIdx + 1,
        raw: lines.slice(i, endIdx + 1).join('\n'),
        level,
        command: `${cmd}${headMatch[2]}`,
        title: headMatch[3].trim(),
        label,
      });
      i = endIdx + 1;
      continue;
    }

    // Display math `\[ ... \]` or `$$ ... $$`
    if (trimmed.startsWith('\\[') || trimmed.startsWith('$$')) {
      const start = i;
      const closeDelim = trimmed.startsWith('\\[') ? '\\]' : '$$';
      if (
        (closeDelim === '\\]' && trimmed.includes('\\]') && trimmed.indexOf('\\]') > 1) ||
        (closeDelim === '$$' && trimmed.lastIndexOf('$$') > 1)
      ) {
        i++;
      } else {
        i++;
        while (i < bodyLimit && !lines[i].includes(closeDelim)) {
          i++;
        }
        if (i < bodyLimit) i++;
      }
      const raw = lines.slice(start, i).join('\n');
      const expr = raw
        .trim()
        .replace(/^\\\[/, '')
        .replace(/\\\]$/, '')
        .replace(/^\$\$/, '')
        .replace(/\$\$$/, '')
        .trim();
      blocks.push({
        id: `math-${start + 1}`,
        kind: 'math',
        startLine: start + 1,
        endLine: i,
        raw,
        envName: closeDelim === '\\]' ? '\\[...\\]' : '$$...$$',
        mathExpr: expr,
      });
      continue;
    }

    // Environments (`\begin{...} ... \end{...}`)
    const envMatch = trimmed.match(BEGIN_ENV_RE);
    if (envMatch) {
      const envName = envMatch[1];
      const openTok = `\\begin{${envName}}`;
      const closeTok = `\\end{${envName}}`;
      const start = i;
      let depth = 0;
      while (i < bodyLimit) {
        if (lines[i].includes(openTok)) depth++;
        if (lines[i].includes(closeTok)) {
          depth--;
          if (depth <= 0) {
            i++;
            break;
          }
        }
        i++;
      }
      const raw = lines.slice(start, i).join('\n');

      if (MATH_ENVS.has(envName)) {
        const inner = raw
          .replace(new RegExp(`^\\s*\\\\begin\\{${envName.replace('*', '\\*')}\\}`), '')
          .replace(new RegExp(`\\\\end\\{${envName.replace('*', '\\*')}\\}\\s*$`), '')
          .replace(/\\label\{[^}]+\}/g, '')
          .trim();
        blocks.push({
          id: `math-${start + 1}`,
          kind: 'math',
          startLine: start + 1,
          endLine: i,
          raw,
          envName,
          mathExpr: inner,
          label: extractLabel(raw),
        });
      } else if (envName === 'table' || envName === 'table*' || envName === 'tabular') {
        blocks.push({
          id: `table-${start + 1}`,
          kind: 'table',
          startLine: start + 1,
          endLine: i,
          raw,
          envName,
          caption: extractCaption(raw),
          label: extractLabel(raw),
        });
      } else if (envName === 'figure' || envName === 'figure*') {
        const imgMatch = raw.match(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/);
        blocks.push({
          id: `fig-${start + 1}`,
          kind: 'figure',
          startLine: start + 1,
          endLine: i,
          raw,
          envName,
          imagePath: imgMatch ? imgMatch[1].trim() : undefined,
          caption: extractCaption(raw),
          label: extractLabel(raw),
        });
      } else if (envName === 'itemize' || envName === 'enumerate') {
        const inner = raw
          .replace(/\\begin\{(?:itemize|enumerate)\}(?:\[[^\]]*\])?/, '')
          .replace(/\\end\{(?:itemize|enumerate)\}/, '');
        const items = inner
          .split(/\\item(?:\[[^\]]*\])?/)
          .map((s) => s.trim())
          .filter(Boolean);
        blocks.push({
          id: `list-${start + 1}`,
          kind: 'list',
          startLine: start + 1,
          endLine: i,
          raw,
          envName,
          listOrdered: envName === 'enumerate',
          listItems: items,
        });
      } else if (envName === 'abstract') {
        const inner = raw
          .replace(/\\begin\{abstract\}/, '')
          .replace(/\\end\{abstract\}/, '')
          .trim();
        blocks.push({
          id: `abstract-${start + 1}`,
          kind: 'paragraph',
          startLine: start + 1,
          endLine: i,
          raw,
          envName: 'abstract',
          title: inner,
        });
      } else {
        blocks.push({
          id: `env-${start + 1}`,
          kind: 'raw-env',
          startLine: start + 1,
          endLine: i,
          raw,
          envName,
        });
      }
      continue;
    }

    // Normal paragraph (stops on blank line, heading, or environment boundary)
    const start = i;
    while (i < bodyLimit) {
      const t = lines[i].trim();
      if (
        t === '' ||
        HEADING_RE.test(t) ||
        BEGIN_ENV_RE.test(t) ||
        t.startsWith('\\[') ||
        t.startsWith('$$') ||
        t === '\\maketitle' ||
        t.startsWith('\\bibliography') ||
        t.startsWith('\\printbibliography')
      ) {
        break;
      }
      i++;
    }
    if (i === start) i++;
    blocks.push({
      id: `para-${start + 1}`,
      kind: 'paragraph',
      startLine: start + 1,
      endLine: i,
      raw: lines.slice(start, i).join('\n'),
    });
  }

  return blocks;
}
