import { StreamLanguage, type StringStream } from '@codemirror/language';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

interface LatexState {
  inMath: 'none' | 'inline' | 'display' | 'bracket';
  inVerbatim: boolean;
}

const MATH_ENVS = new Set([
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'eqnarray',
  'eqnarray*',
  'split',
  'flalign',
  'flalign*',
]);

const VERBATIM_ENVS = new Set(['verbatim', 'Verbatim', 'lstlisting', 'minted']);

const SECTION_CMDS = new Set([
  'part',
  'chapter',
  'section',
  'subsection',
  'subsubsection',
  'paragraph',
  'title',
  'author',
  'maketitle',
  'documentclass',
  'usepackage',
]);

export const latexStreamLanguage = StreamLanguage.define<LatexState>({
  name: 'latex',
  startState: () => ({ inMath: 'none', inVerbatim: false }),

  token(stream: StringStream, state: LatexState): string | null {
    // Handle verbatim environments
    if (state.inVerbatim) {
      if (stream.match(/\\end\{(?:verbatim|Verbatim|lstlisting|minted)\}/)) {
        state.inVerbatim = false;
        return 'keyword';
      }
      stream.next();
      return 'monospace';
    }

    // Comments: unescaped %
    if (stream.peek() === '%') {
      stream.skipToEnd();
      return 'comment';
    }

    // Display math $$
    if (stream.match('$$')) {
      state.inMath = state.inMath === 'display' ? 'none' : 'display';
      return 'operator';
    }

    // Inline math $
    if (stream.peek() === '$') {
      stream.next();
      if (state.inMath === 'inline') {
        state.inMath = 'none';
      } else if (state.inMath === 'none') {
        state.inMath = 'inline';
      }
      return 'operator';
    }

    // \[ and \]
    if (stream.match('\\[')) {
      state.inMath = 'bracket';
      return 'operator';
    }
    if (stream.match('\\]')) {
      if (state.inMath === 'bracket') state.inMath = 'none';
      return 'operator';
    }

    // \begin{env} and \end{env}
    const envMatch = stream.match(/^\\(begin|end)\{([a-zA-Z0-9*_-]+)\}/);
    if (envMatch && Array.isArray(envMatch)) {
      const kind = envMatch[1];
      const envName = envMatch[2];
      if (VERBATIM_ENVS.has(envName)) {
        state.inVerbatim = kind === 'begin';
      } else if (MATH_ENVS.has(envName)) {
        state.inMath = kind === 'begin' ? 'display' : 'none';
      }
      return 'keyword';
    }

    // Escaped characters like \%, \_, \&, \{, \\
    if (stream.match(/^\\[^a-zA-Z@]/)) {
      return 'escape';
    }

    // Control sequence \command
    const cmdMatch = stream.match(/^\\[a-zA-Z@]+\*?/);
    if (cmdMatch && Array.isArray(cmdMatch)) {
      const cmd = cmdMatch[0].slice(1).replace(/\*$/, '');
      if (SECTION_CMDS.has(cmd)) return 'heading';
      if (cmd === 'label' || cmd === 'ref' || cmd === 'eqref' || cmd === 'cite' || cmd === 'parencite' || cmd === 'textcite') {
        return 'link';
      }
      if (state.inMath !== 'none') return 'atom';
      return 'tagName';
    }

    // BibTeX @article{...
    if (stream.sol() && stream.match(/^\s*@[a-zA-Z]+/)) {
      return 'keyword';
    }

    // Braces & brackets
    const ch = stream.peek();
    if (ch === '{' || ch === '}') {
      stream.next();
      return 'brace';
    }
    if (ch === '[' || ch === ']') {
      stream.next();
      return 'squareBracket';
    }

    // Math operators & numbers
    if (state.inMath !== 'none') {
      if (stream.match(/^[0-9]+(?:\.[0-9]+)?/)) return 'number';
      if (stream.match(/^[_^=+\-*/<>|&]+/)) return 'operator';
      stream.next();
      return 'string';
    }

    // Regular text
    stream.next();
    return null;
  },
});

// Clean Orca Daylight syntax palette (refined, calm, readable)
export const latexLightHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.comment, color: '#8e8e93', fontStyle: 'italic' },
    { tag: t.keyword, color: '#7c3aed', fontWeight: '600' },
    { tag: t.heading, color: '#0f766e', fontWeight: '700' },
    { tag: t.tagName, color: '#2563eb' },
    { tag: t.link, color: '#b45309', fontWeight: '500' },
    { tag: t.string, color: '#059669' },
    { tag: t.atom, color: '#0284c7' },
    { tag: t.operator, color: '#db2777' },
    { tag: t.number, color: '#0d9488' },
    { tag: t.brace, color: '#64748b' },
    { tag: t.squareBracket, color: '#71717a' },
    { tag: t.escape, color: '#9333ea' },
    { tag: t.monospace, color: '#3f3f46' },
  ])
);

// Clean Orca Obsidian Dark syntax palette
export const latexDarkHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.comment, color: '#71717a', fontStyle: 'italic' },
    { tag: t.keyword, color: '#c084fc', fontWeight: '500' },
    { tag: t.heading, color: '#5eead4', fontWeight: '700' },
    { tag: t.tagName, color: '#60a5fa' },
    { tag: t.link, color: '#fbbf24' },
    { tag: t.string, color: '#6ee7b7' },
    { tag: t.atom, color: '#7dd3fc' },
    { tag: t.operator, color: '#f472b6' },
    { tag: t.number, color: '#a7f3d0' },
    { tag: t.brace, color: '#94a3b8' },
    { tag: t.squareBracket, color: '#71717a' },
    { tag: t.escape, color: '#d8b4fe' },
    { tag: t.monospace, color: '#d4d4d8' },
  ])
);
