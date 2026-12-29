import { snippetCompletion, type Completion } from '@codemirror/autocomplete';

/**
 * Offline package-aware CWL command & snippet knowledge base.
 * Activated dynamically when `\usepackage{...}` is detected in the active LaTeX document.
 */
export const PACKAGE_CWL_MAP: Record<string, Completion[]> = {
  amsmath: [
    snippetCompletion('\\DeclareMathOperator{\\${1:op}}{${2:text}}', {
      label: '\\DeclareMathOperator',
      detail: 'amsmath · 定义数学算子',
      type: 'keyword',
    }),
    snippetCompletion('\\operatorname{${1:arg}}', {
      label: '\\operatorname',
      detail: 'amsmath · 临时正体算子',
      type: 'function',
    }),
    snippetCompletion('\\substack{${1:a} \\\\ ${2:b}}', {
      label: '\\substack',
      detail: 'amsmath · 多行下标',
      type: 'function',
    }),
    snippetCompletion('\\overset{${1:top}}{${2:base}}', {
      label: '\\overset',
      detail: 'amsmath · 上方标注',
      type: 'function',
    }),
    snippetCompletion('\\underset{${1:bot}}{${2:base}}', {
      label: '\\underset',
      detail: 'amsmath · 下方标注',
      type: 'function',
    }),
    { label: '\\notag', detail: 'amsmath · 隐藏当前行编号', type: 'keyword' },
    { label: '\\intertext', detail: 'amsmath · 对齐公式间插文本', type: 'function' },
  ],
  siunitx: [
    snippetCompletion('\\qty{${1:9.81}}{${2:\\meter\\per\\second\\squared}}', {
      label: '\\qty',
      detail: 'siunitx · 数值与国际单位',
      type: 'function',
    }),
    snippetCompletion('\\num{${1:1.23e-4}}', {
      label: '\\num',
      detail: 'siunitx · 科学计数格式化',
      type: 'function',
    }),
    snippetCompletion('\\unit{${1:\\kilo\\gram}}', {
      label: '\\unit',
      detail: 'siunitx · 独立物理单位',
      type: 'function',
    }),
    snippetCompletion('\\SI{${1:10}}{${2:\\milli\\second}}', {
      label: '\\SI',
      detail: 'siunitx · 数值+单位 (v2 兼容)',
      type: 'function',
    }),
  ],
  booktabs: [
    { label: '\\toprule', detail: 'booktabs · 三线表顶线', type: 'keyword' },
    { label: '\\midrule', detail: 'booktabs · 三线表中线', type: 'keyword' },
    { label: '\\bottomrule', detail: 'booktabs · 三线表底线', type: 'keyword' },
    snippetCompletion('\\cmidrule(lr){${1:2}-${2:3}}', {
      label: '\\cmidrule',
      detail: 'booktabs · 局部横线',
      type: 'keyword',
    }),
    { label: '\\addlinespace', detail: 'booktabs · 额外行间距', type: 'keyword' },
  ],
  algorithm2e: [
    snippetCompletion('\\KwIn{${1:Input}}', { label: '\\KwIn', detail: 'algorithm2e · 算法输入', type: 'keyword' }),
    snippetCompletion('\\KwOut{${1:Output}}', { label: '\\KwOut', detail: 'algorithm2e · 算法输出', type: 'keyword' }),
    snippetCompletion('\\For{${1:cond}}{\n  ${2}\n}', { label: '\\For', detail: 'algorithm2e · For 循环', type: 'keyword' }),
    snippetCompletion('\\While{${1:cond}}{\n  ${2}\n}', { label: '\\While', detail: 'algorithm2e · While 循环', type: 'keyword' }),
    snippetCompletion('\\If{${1:cond}}{\n  ${2}\n}', { label: '\\If', detail: 'algorithm2e · If 分支', type: 'keyword' }),
    snippetCompletion('\\Return{${1:val}}\\; ', { label: '\\Return', detail: 'algorithm2e · 返回值', type: 'keyword' }),
  ],
  hyperref: [
    snippetCompletion('\\href{${1:https://}}{${2:text}}', { label: '\\href', detail: 'hyperref · 超链接文本', type: 'function' }),
    snippetCompletion('\\url{${1:https://}}', { label: '\\url', detail: 'hyperref · 网址链接', type: 'function' }),
    snippetCompletion('\\autoref{${1:label}}', { label: '\\autoref', detail: 'hyperref · 带类型前缀引用', type: 'function' }),
    snippetCompletion('\\hypersetup{${1:colorlinks=true}}', { label: '\\hypersetup', detail: 'hyperref · 超链接配置', type: 'keyword' }),
  ],
  cleveref: [
    snippetCompletion('\\cref{${1:label}}', { label: '\\cref', detail: 'cleveref · 智能小写引用', type: 'function' }),
    snippetCompletion('\\Cref{${1:label}}', { label: '\\Cref', detail: 'cleveref · 智能句首大写引用', type: 'function' }),
  ],
  xcolor: [
    snippetCompletion('\\textcolor{${1:blue}}{${2:text}}', { label: '\\textcolor', detail: 'xcolor · 着色文本', type: 'function' }),
    snippetCompletion('\\colorbox{${1:yellow}}{${2:text}}', { label: '\\colorbox', detail: 'xcolor · 背景色框', type: 'function' }),
    snippetCompletion('\\definecolor{${1:name}}{HTML}{${2:005FB8}}', { label: '\\definecolor', detail: 'xcolor · 定义颜色', type: 'keyword' }),
  ],
  tikz: [
    snippetCompletion('\\draw[${1:->}] (${2:0,0}) -- (${3:2,0});', { label: '\\draw', detail: 'tikz · 绘制路径', type: 'function' }),
    snippetCompletion('\\node[${1:draw}] (${2:n1}) at (${3:0,0}) {${4:Label}};', { label: '\\node', detail: 'tikz · 创建节点', type: 'function' }),
    snippetCompletion('\\fill[${1:blue!20}] (${2:0,0}) rectangle (${3:2,1});', { label: '\\fill', detail: 'tikz · 填充图形', type: 'function' }),
  ],
  biblatex: [
    snippetCompletion('\\parencite{${1:key}}', { label: '\\parencite', detail: 'biblatex · 括号引用', type: 'function' }),
    snippetCompletion('\\textcite{${1:key}}', { label: '\\textcite', detail: 'biblatex · 行内作者引用', type: 'function' }),
    snippetCompletion('\\addbibresource{${1:references.bib}}', { label: '\\addbibresource', detail: 'biblatex · 注册文献库', type: 'keyword' }),
    { label: '\\printbibliography', detail: 'biblatex · 输出参考文献列表', type: 'keyword' },
  ],
  listings: [
    snippetCompletion('\\lstinline|${1:code}|', { label: '\\lstinline', detail: 'listings · 行内代码', type: 'function' }),
    snippetCompletion('\\lstinputlisting[language=${1:Python}]{${2:file.py}}', { label: '\\lstinputlisting', detail: 'listings · 导入源码文件', type: 'function' }),
  ],
  tcolorbox: [
    snippetCompletion('\\begin{tcolorbox}[title=${1:Title}]\n  ${2}\n\\end{tcolorbox}', {
      label: '\\tcolorbox',
      detail: 'tcolorbox · 彩色圆角卡片框',
      type: 'keyword',
    }),
  ],
  ctex: [
    snippetCompletion('\\zihao{${1:5}}', { label: '\\zihao', detail: 'ctex · 中文字号 (初号~八号)', type: 'function' }),
    snippetCompletion('\\ctexset{${1:section/format=\\Large\\bfseries}}', { label: '\\ctexset', detail: 'ctex · 中文版式配置', type: 'keyword' }),
  ],
  beamer: [
    snippetCompletion('\\frametitle{${1:Title}}', { label: '\\frametitle', detail: 'beamer · 幻灯片标题', type: 'keyword' }),
    { label: '\\pause', detail: 'beamer · 逐步显示断点', type: 'keyword' },
    snippetCompletion('\\alert{${1:text}}', { label: '\\alert', detail: 'beamer · 高亮强调文本', type: 'function' }),
  ],
  mhchem: [
    snippetCompletion('\\ce{${1:H2O}}', { label: '\\ce', detail: 'mhchem · 化学式/方程式', type: 'function' }),
  ],
};

/** Extracts all packages imported via `\usepackage{a,b}` or `\documentclass{ctexart|beamer}` */
export function extractActivePackages(docText: string): Set<string> {
  const pkgs = new Set<string>();
  const usePkgRe = /\\usepackage(?:\[[^\]]*\])?\{([^{}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = usePkgRe.exec(docText)) !== null) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim();
      if (cleaned) pkgs.add(cleaned);
    }
  }
  if (/\\documentclass(?:\[[^\]]*\])?\{ctex/.test(docText)) pkgs.add('ctex');
  if (/\\documentclass(?:\[[^\]]*\])?\{beamer/.test(docText)) pkgs.add('beamer');
  return pkgs;
}

/** Extracts user-defined `\newcommand{\foo}` & `\DeclareMathOperator{\bar}` macros in active doc */
export function extractUserMacros(docText: string): Completion[] {
  const out: Completion[] = [];
  const seen = new Set<string>();
  const re = /\\(?:re)?newcommand\*?\{?(\\[a-zA-Z@]+)\}?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(docText)) !== null) {
    const cmd = m[1];
    if (!seen.has(cmd)) {
      seen.add(cmd);
      out.push({ label: cmd, detail: '自定义宏 (\\newcommand)', type: 'function' });
    }
  }
  return out;
}
