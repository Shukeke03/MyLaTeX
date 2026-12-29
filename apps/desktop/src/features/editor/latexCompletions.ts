import {
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';

import type { ProjectIndex, UserPluginManifest } from '../../types/ide';
import {
  extractActivePackages,
  extractUserMacros,
  PACKAGE_CWL_MAP,
} from './cwlPackages';

const COMMON_ENVS: Array<{ name: string; detail: string; body?: string }> = [
  { name: 'equation', detail: '编号行间公式', body: '  \\label{eq:${1:name}}\n  ${2}' },
  { name: 'equation*', detail: '无编号行间公式', body: '  ${1}' },
  { name: 'align', detail: '多行对齐公式', body: '  ${1:a} &= ${2:b} \\\\\n  ${3:c} &= ${4:d}' },
  { name: 'align*', detail: '无编号多行对齐公式', body: '  ${1:a} &= ${2:b}' },
  {
    name: 'figure',
    detail: '浮动图片环境',
    body: '  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${1:fig}}\n  \\caption{${2:Caption}}\n  \\label{fig:${3:label}}',
  },
  {
    name: 'table',
    detail: '学术三线表 (booktabs)',
    body: '  \\centering\n  \\caption{${1:Caption}}\n  \\label{tab:${2:label}}\n  \\begin{tabular}{@{}lcc@{}}\n    \\toprule\n    ${3:Col1} & ${4:Col2} & ${5:Col3} \\\\\n    \\midrule\n    ${6} & & \\\\\n    \\bottomrule\n  \\end{tabular}',
  },
  { name: 'itemize', detail: '无序列表', body: '  \\item ${1}' },
  { name: 'enumerate', detail: '有序列表', body: '  \\item ${1}' },
  { name: 'abstract', detail: '论文摘要', body: '  ${1}' },
  { name: 'theorem', detail: '定理环境', body: '  ${1}' },
  { name: 'proof', detail: '证明环境', body: '  ${1}' },
  { name: 'cases', detail: '分段函数', body: '  ${1:x}, & \\text{if } ${2:x > 0} \\\\\n  ${3:0}, & \\text{otherwise}' },
  { name: 'bmatrix', detail: '方括号矩阵', body: '  ${1:a} & ${2:b} \\\\\n  ${3:c} & ${4:d}' },
  { name: 'pmatrix', detail: '圆括号矩阵', body: '  ${1:a} & ${2:b} \\\\\n  ${3:c} & ${4:d}' },
  { name: 'tikzpicture', detail: 'TikZ 矢量绘图', body: '  \\draw (0,0) -- (2,0);' },
  { name: 'frame', detail: 'Beamer 幻灯片页', body: '  \\frametitle{${1:Slide Title}}\n  ${2}' },
  { name: 'minipage', detail: '小页布局', body: '  ${1}' },
  { name: 'lstlisting', detail: '代码块 (listings)', body: '  ${1}' },
  { name: 'verbatim', detail: '原样文本块', body: '  ${1}' },
];

const COMMON_COMMANDS: Completion[] = [
  snippetCompletion('\\section{${1:Title}}\n\\label{sec:${2:label}}', {
    label: '\\section',
    detail: '一级章节',
    type: 'keyword',
  }),
  snippetCompletion('\\subsection{${1:Title}}', {
    label: '\\subsection',
    detail: '二级章节',
    type: 'keyword',
  }),
  snippetCompletion('\\subsubsection{${1:Title}}', {
    label: '\\subsubsection',
    detail: '三级章节',
    type: 'keyword',
  }),
  snippetCompletion('\\chapter{${1:Title}}', {
    label: '\\chapter',
    detail: '章 (book/report)',
    type: 'keyword',
  }),
  snippetCompletion('\\textbf{${1:text}}', { label: '\\textbf', detail: '加粗', type: 'function' }),
  snippetCompletion('\\textit{${1:text}}', { label: '\\textit', detail: '斜体', type: 'function' }),
  snippetCompletion('\\emph{${1:text}}', { label: '\\emph', detail: '强调', type: 'function' }),
  snippetCompletion('\\texttt{${1:code}}', { label: '\\texttt', detail: '等宽字体', type: 'function' }),
  snippetCompletion('\\underline{${1:text}}', { label: '\\underline', detail: '下划线', type: 'function' }),
  snippetCompletion('\\footnote{${1:note}}', { label: '\\footnote', detail: '脚注', type: 'function' }),
  snippetCompletion('\\usepackage{${1:package}}', { label: '\\usepackage', detail: '引入宏包', type: 'keyword' }),
  snippetCompletion('\\cite{${1}}', { label: '\\cite', detail: '引用文献', type: 'function' }),
  snippetCompletion('\\ref{${1}}', { label: '\\ref', detail: '交叉引用', type: 'function' }),
  snippetCompletion('\\eqref{${1}}', { label: '\\eqref', detail: '公式括号引用', type: 'function' }),
  snippetCompletion('\\label{${1}}', { label: '\\label', detail: '定义标签', type: 'function' }),
  snippetCompletion('\\includegraphics[width=${1:0.8}\\linewidth]{${2:file}}', {
    label: '\\includegraphics',
    detail: '插入图片',
    type: 'function',
  }),
  snippetCompletion('\\input{${1:file}}', { label: '\\input', detail: '引入子文件', type: 'keyword' }),
  snippetCompletion('\\include{${1:file}}', { label: '\\include', detail: '分页引入子文件', type: 'keyword' }),
  snippetCompletion('\\frac{${1:num}}{${2:den}}', { label: '\\frac', detail: '分数', type: 'operator' }),
  snippetCompletion('\\sqrt{${1:x}}', { label: '\\sqrt', detail: '平方根', type: 'operator' }),
  snippetCompletion('\\sum_{${1:i=1}}^{${2:n}}', { label: '\\sum', detail: '求和', type: 'operator' }),
  snippetCompletion('\\prod_{${1:i=1}}^{${2:n}}', { label: '\\prod', detail: '连乘', type: 'operator' }),
  snippetCompletion('\\int_{${1:a}}^{${2:b}} ${3} \\, d${4:x}', { label: '\\int', detail: '定积分', type: 'operator' }),
  snippetCompletion('\\lim_{${1:x \\to \\infty}}', { label: '\\lim', detail: '极限', type: 'operator' }),
  snippetCompletion('\\mathbb{${1:R}}', { label: '\\mathbb', detail: '黑板粗体', type: 'operator' }),
  snippetCompletion('\\mathcal{${1:L}}', { label: '\\mathcal', detail: '花体字母', type: 'operator' }),
  snippetCompletion('\\mathbf{${1:x}}', { label: '\\mathbf', detail: '粗体向量/矩阵', type: 'operator' }),
  snippetCompletion('\\mathrm{${1:d}}', { label: '\\mathrm', detail: '正体数学符号', type: 'operator' }),
  snippetCompletion('\\text{${1:text}}', { label: '\\text', detail: '公式内正文', type: 'operator' }),
  snippetCompletion('\\left( ${1} \\right)', { label: '\\left(', detail: '自适应括号', type: 'operator' }),
  snippetCompletion('\\begin{${1:env}}\n  ${2}\n\\end{${1:env}}', {
    label: '\\begin',
    detail: '新建环境块',
    type: 'keyword',
  }),
  ...[
    'alpha',
    'beta',
    'gamma',
    'delta',
    'epsilon',
    'varepsilon',
    'theta',
    'lambda',
    'mu',
    'pi',
    'sigma',
    'tau',
    'phi',
    'varphi',
    'omega',
    'Gamma',
    'Delta',
    'Theta',
    'Lambda',
    'Sigma',
    'Omega',
    'infty',
    'partial',
    'nabla',
    'cdot',
    'times',
    'otimes',
    'leq',
    'geq',
    'neq',
    'approx',
    'equiv',
    'in',
    'notin',
    'subset',
    'subseteq',
    'cup',
    'cap',
    'forall',
    'exists',
    'rightarrow',
    'Rightarrow',
    'leftrightarrow',
    'mapsto',
    'ldots',
    'cdots',
    'vdots',
    'ddots',
    'toprule',
    'midrule',
    'bottomrule',
    'centering',
    'caption',
    'tableofcontents',
    'newpage',
  ].map(
    (name): Completion => ({
      label: `\\${name}`,
      type: 'constant',
    })
  ),
];

export function createLatexCompletionSource(
  getIndex: () => ProjectIndex | null,
  getPlugins?: () => UserPluginManifest[]
) {
  return (context: CompletionContext): CompletionResult | null => {
    const index = getIndex();

    // 1. \cite{...} / \parencite{...} / \textcite{...}
    const citeMatch = context.matchBefore(/\\(?:[a-z]*cite[a-z]*\*?)(?:\[[^\]]*\])*\{[^{}]*$/);
    if (citeMatch && index) {
      const bracePos = citeMatch.text.lastIndexOf('{');
      const commaPos = citeMatch.text.lastIndexOf(',');
      const startOffset = Math.max(bracePos, commaPos) + 1;
      const from = citeMatch.from + startOffset;
      return {
        from,
        options: index.citations.map((c) => ({
          label: c.key,
          detail: [c.year, c.author.split(' and ')[0]].filter(Boolean).join(' · '),
          info: c.title || `${c.entryType} (${c.file}:${c.line})`,
          type: 'variable',
        })),
      };
    }

    // 2. \ref{...} / \eqref{...} / \autoref{...} / \cref{...}
    const refMatch = context.matchBefore(/\\(?:eq|auto|c|C|page|name)?ref\*?\{[^{}]*$/);
    if (refMatch && index) {
      const bracePos = refMatch.text.lastIndexOf('{');
      return {
        from: refMatch.from + bracePos + 1,
        options: index.labels.map((l) => ({
          label: l.label,
          detail: `${l.file}:${l.line}`,
          info: l.context,
          type: 'property',
        })),
      };
    }

    // 3. \includegraphics[...]{...}
    const imgMatch = context.matchBefore(/\\includegraphics(?:\[[^\]]*\])?\{[^{}]*$/);
    if (imgMatch && index) {
      const bracePos = imgMatch.text.lastIndexOf('{');
      return {
        from: imgMatch.from + bracePos + 1,
        options: index.images.map((img) => ({
          label: img,
          detail: '项目图片',
          type: 'text',
        })),
      };
    }

    // 4. \input{...} / \include{...}
    const inputMatch = context.matchBefore(/\\(?:input|include|subfile)\{[^{}]*$/);
    if (inputMatch && index) {
      const bracePos = inputMatch.text.lastIndexOf('{');
      return {
        from: inputMatch.from + bracePos + 1,
        options: index.texFiles.map((f) => ({
          label: f.replace(/\.tex$/, ''),
          detail: f,
          type: 'text',
        })),
      };
    }

    // 5. \begin{... -> auto-complete with matching \end{...}
    const beginMatch = context.matchBefore(/\\begin\{[a-zA-Z0-9*_-]*$/);
    if (beginMatch) {
      const bracePos = beginMatch.text.lastIndexOf('{');
      return {
        from: beginMatch.from + bracePos + 1,
        options: COMMON_ENVS.map((env) =>
          snippetCompletion(`${env.name}}\n${env.body ?? '  ${1}'}\n\\end{${env.name}}`, {
            label: env.name,
            detail: env.detail,
            type: 'keyword',
          })
        ),
      };
    }

    // 6. General \command completion (merged with active \usepackage CWL + custom \newcommand!)
    const cmdMatch = context.matchBefore(/\\[a-zA-Z@]*$/);
    if (cmdMatch && (cmdMatch.text.length >= 2 || context.explicit)) {
      const docText = context.state.doc.toString();
      const activePkgs = extractActivePackages(docText);
      const dynamicOptions: Completion[] = [...COMMON_COMMANDS];
      const seen = new Set(dynamicOptions.map((c) => c.label));

      for (const pkg of activePkgs) {
        const cwlItems = PACKAGE_CWL_MAP[pkg];
        if (cwlItems) {
          for (const item of cwlItems) {
            if (!seen.has(item.label)) {
              seen.add(item.label);
              dynamicOptions.push(item);
            }
          }
        }
      }

      for (const macro of extractUserMacros(docText)) {
        if (!seen.has(macro.label)) {
          seen.add(macro.label);
          dynamicOptions.push(macro);
        }
      }

      if (getPlugins) {
        for (const plugin of getPlugins()) {
          if (!plugin.enabled) continue;
          for (const sn of plugin.snippets) {
            if (!seen.has(sn.trigger)) {
              seen.add(sn.trigger);
              dynamicOptions.push({
                label: sn.trigger,
                detail: `[插件] ${sn.label}`,
                info: sn.description,
                apply: sn.body,
                type: 'keyword',
              });
            }
          }
        }
      }

      return {
        from: cmdMatch.from,
        options: dynamicOptions,
      };
    }

    return null;
  };
}
