import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const roundName = process.argv[2] || 'orca-audit';
const screenshotDir = process.env.MYLATEX_UI_AUDIT_DIR
  ? path.resolve(process.env.MYLATEX_UI_AUDIT_DIR, roundName)
  : path.join(os.tmpdir(), 'mylatex-ui-audit', roundName);
fs.mkdirSync(screenshotDir, { recursive: true });

// 1. Compile a REAL multi-page Chinese PDF fixture using MyLaTeX's OWN bundled offline TeX runtime (zero MacTeX dependency!)
function resolveBundledXelatex() {
  const bundledRoot = path.resolve(desktopDir, 'src-tauri/bundled-runtime/texlive-runtime');
  const binParent = path.join(bundledRoot, 'bin');
  if (fs.existsSync(binParent)) {
    for (const arch of fs.readdirSync(binParent)) {
      const candidate = path.join(binParent, arch, 'xelatex');
      if (fs.existsSync(candidate)) {
        return { xelatex: candidate, binDir: path.join(binParent, arch), rtRoot: bundledRoot };
      }
    }
  }
  return { xelatex: '/Library/TeX/texbin/xelatex', binDir: '/Library/TeX/texbin', rtRoot: null };
}

function ensureRealPdfFixture() {
  const cachedPdf = path.join(os.tmpdir(), 'mylatex-ui-audit-fixture.pdf');
  if (fs.existsSync(cachedPdf) && fs.statSync(cachedPdf).size > 10000) {
    return fs.readFileSync(cachedPdf);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mylatex-fixture-'));
  const tex = String.raw`\documentclass[11pt,a4paper]{ctexart}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,booktabs}
\title{\textbf{MyLaTeX UI 自动化审查测试文档}}
\author{MyLaTeX QA}
\begin{document}
\maketitle
\section{引言}
这是一段用于测试 Orca 风格 UI、60fps 平滑缩放、左侧不裁切与高分屏清晰度的真实编译中文段落。
\begin{equation}
  \mathrm{Attention}(Q,K,V)=\mathrm{softmax}\!\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
\end{equation}
\section{三线表测试}
\begin{table}[h]\centering
\begin{tabular}{@{}lll@{}}
\toprule
模块 & 状态 & 说明 \\
\midrule
Orca 浅色/深色 & 测试中 & 全区域风格统一、无多余累赘栏 \\
PDF 平滑缩放 & 测试中 & 60fps 无卡顿、触控板灵敏度柔和、220\% 不裁切 \\
\bottomrule
\end{tabular}
\end{table}
\newpage
\section{第二页验证}
用于验证多页滚动与页码追踪。
\end{document}
`;
  fs.writeFileSync(path.join(tmpDir, 'main.tex'), tex, 'utf8');
  const { xelatex, binDir, rtRoot } = resolveBundledXelatex();
  const env = {
    HOME: os.homedir(),
    PATH: `${binDir}:/usr/bin:/bin`,
  };
  if (rtRoot) {
    env.TEXMFROOT = rtRoot;
    env.TEXMFDIST = path.join(rtRoot, 'texmf-dist');
    env.TEXMFVAR = path.join(tmpDir, 'texmf-var');
    env.TEXMFCONFIG = path.join(tmpDir, 'texmf-config');
  }
  execFileSync(xelatex, ['-interaction=nonstopmode', 'main.tex'], {
    cwd: tmpDir,
    env,
    stdio: 'pipe',
  });
  const outPdf = path.join(tmpDir, 'main.pdf');
  const bytes = fs.readFileSync(outPdf);
  fs.writeFileSync(cachedPdf, bytes);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return bytes;
}

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAPklEQVR42u3PMQ0AAAwDoP4/tJ1gA2oFSVtVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVfXWA/ePAAEq17lRAAAAAElFTkSuQmCC';

function parseRgb(str) {
  const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] ? Number(m[4]) : 1 };
}

function luminance(rgb) {
  if (!rgb) return -1;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const pdfBytes = ensureRealPdfFixture();
const pdfBase64 = pdfBytes.toString('base64');

const port = 4179;
const serverUrl = `http://127.0.0.1:${port}`;
const previewProc = spawn('npx', ['vite', 'preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
  cwd: desktopDir,
  stdio: 'pipe',
});

const findings = [];
const passes = [];

function check(name, condition, detail = '') {
  if (condition) {
    passes.push({ name, detail });
    console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    findings.push({ name, detail });
    console.log(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

try {
  await waitForServer(serverUrl);
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });

  // Realistic Tauri 2 IPC mock backed by our real compiled PDF
  await context.addInitScript(({ pdfBase64, pngBase64 }) => {
    const b64ToBuf = (b64) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    };

    const filesMap = {
      'main.tex': `% !TEX program = xelatex
\\documentclass[11pt,a4paper]{ctexart}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath,amssymb,booktabs,hyperref}

\\title{\\textbf{MyLaTeX 离线中文论文模板示例}}
\\author{MyLaTeX 工作室}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{引言}
\\label{sec:intro}
欢迎使用 MyLaTeX，行内公式 $E = mc^2$ 支持悬停预览，文献引用 \\cite{knuth1984texbook}。

\\section{数学公式}
\\label{sec:math}
\\begin{equation}
  \\label{eq:attention}
  \\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V.
\\end{equation}

\\input{sections/experiments}
\\bibliographystyle{plain}
\\bibliography{references}
\\end{document}
`,
      'sections/experiments.tex': `\\section{实验分析与超长标题用于检验侧边栏与大纲截断显示效果}
\\label{sec:exp}
如式~\\eqref{eq:attention} 所示，实验结果表明本地离线编译零超时。
`,
      'references.bib': `@book{knuth1984texbook,
  author    = {Donald E. Knuth},
  title     = {The TeXbook},
  publisher = {Addison-Wesley},
  year      = {1984}
}
@article{vaswani2017attention,
  author    = {Ashish Vaswani and Noam Shazeer},
  title     = {Attention Is All You Need},
  year      = {2017}
}
`,
    };

    const projectInfo = {
      rootPath: '/Users/demo/Documents/MyLaTeX/MyLaTeX-中文论文示例',
      name: 'MyLaTeX-中文论文示例',
      mainFile: 'main.tex',
      recommendedEngine: 'xelatex',
      recommendedReason: '检测到中文/字体宏包 (ctex)，已自动推荐使用 XeLaTeX',
      files: [
        {
          name: 'sections',
          path: 'sections',
          isDir: true,
          size: 0,
          extension: null,
          children: [
            {
              name: 'experiments.tex',
              path: 'sections/experiments.tex',
              isDir: false,
              size: 180,
              extension: 'tex',
              children: null,
            },
          ],
        },
        {
          name: 'figures',
          path: 'figures',
          isDir: true,
          size: 0,
          extension: null,
          children: [
            {
              name: 'architecture-diagram-very-long-name.png',
              path: 'figures/architecture-diagram-very-long-name.png',
              isDir: false,
              size: 1024,
              extension: 'png',
              children: null,
            },
          ],
        },
        { name: 'main.tex', path: 'main.tex', isDir: false, size: 650, extension: 'tex', children: null },
        { name: 'references.bib', path: 'references.bib', isDir: false, size: 320, extension: 'bib', children: null },
      ],
    };

    const projectIndex = {
      outline: [
        { level: 2, command: 'section', title: '引言', file: 'main.tex', line: 13 },
        { level: 2, command: 'section', title: '数学公式', file: 'main.tex', line: 17 },
        {
          level: 2,
          command: 'section',
          title: '实验分析与超长标题用于检验侧边栏与大纲截断显示效果',
          file: 'sections/experiments.tex',
          line: 1,
        },
      ],
      labels: [
        { label: 'sec:intro', file: 'main.tex', line: 14, context: '\\label{sec:intro}' },
        { label: 'eq:attention', file: 'main.tex', line: 20, context: '\\label{eq:attention}' },
      ],
      citations: [
        {
          key: 'knuth1984texbook',
          entryType: 'book',
          title: 'The TeXbook',
          author: 'Donald E. Knuth',
          year: '1984',
          file: 'references.bib',
          line: 1,
        },
        {
          key: 'vaswani2017attention',
          entryType: 'article',
          title: 'Attention Is All You Need',
          author: 'Ashish Vaswani and Noam Shazeer',
          year: '2017',
          file: 'references.bib',
          line: 7,
        },
      ],
      images: ['figures/architecture-diagram-very-long-name.png'],
      texFiles: ['main.tex', 'sections/experiments.tex'],
    };

    window.__AUDIT_CALLS__ = [];
    let cbId = 1;
    const callbacks = new Map();

    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { windowLabel: 'main', label: 'main' },
      },
      transformCallback(fn) {
        const id = cbId++;
        callbacks.set(id, fn);
        return id;
      },
      unregisterCallback(id) {
        callbacks.delete(id);
      },
      async invoke(cmd, args = {}) {
        window.__AUDIT_CALLS__.push({ cmd, args });
        if (cmd.startsWith('plugin:event|')) return 1;
        if (cmd.startsWith('plugin:window|')) return null;

        switch (cmd) {
          case 'get_tex_runtime':
            return {
              available: true,
              source: 'MyLaTeX 内置离线 TeX (standard)',
              binDir: '/Applications/MyLaTeX.app/Contents/Resources/texlive-runtime/bin/universal-darwin',
              version: 'XeTeX 3.141592653 (TeX Live 2026)',
              isActive: true,
              isRelocatable: true,
              hasLatexmk: true,
              hasPdflatex: true,
              hasXelatex: true,
              hasLualatex: true,
              hasSynctex: true,
              hasBiber: true,
              hasBibtex: true,
              hasTexcount: true,
              hasChktex: true,
              hasTlmgr: true,
              hasTexlab: true,
              texlabPath: '/Applications/MyLaTeX.app/Contents/Resources/texlive-runtime/bin/universal-darwin/texlab',
              tlpdbIndexedFiles: 23940,
            };
          case 'list_tex_runtimes':
            return [
              {
                available: true,
                source: 'MyLaTeX 内置离线 TeX (standard)',
                binDir: '/Applications/MyLaTeX.app/Contents/Resources/texlive-runtime/bin/universal-darwin',
                version: 'XeTeX 3.141592653 (TeX Live 2026)',
                isActive: true,
                isRelocatable: true,
                hasLatexmk: true,
                hasPdflatex: true,
                hasXelatex: true,
                hasLualatex: true,
                hasSynctex: true,
                hasBiber: true,
                hasBibtex: true,
                hasTexcount: true,
                hasChktex: true,
                hasTlmgr: true,
                hasTexlab: true,
                texlabPath: '/Applications/MyLaTeX.app/Contents/Resources/texlive-runtime/bin/universal-darwin/texlab',
                tlpdbIndexedFiles: 23940,
              },
            ];
          case 'lint_latex_buffer':
            return [
              {
                id: 'spell-typo-15-algorithmn',
                severity: 'warning',
                file: 'main.tex',
                line: 15,
                message: '疑似英文拼写错误: `MyLaTeX` → 建议 `MyLaTeX Studio`',
                rawExcerpt: '欢迎使用 MyLaTeX',
                hint: '离线学术拼写词典 + ChkTeX 实时检查。',
                category: 'Spellcheck',
                missingPackage: null,
                quickFix: {
                  label: '修正为 `MyLaTeX Studio`',
                  original: 'MyLaTeX',
                  replacement: 'MyLaTeX Studio',
                },
              },
            ];
          case 'list_history_snapshots':
            return [
              {
                id: 'snap-1',
                timestampMs: Date.now() - 60000,
                label: '投稿初稿里程碑',
                trigger: 'manual',
                fileCount: 3,
                changedFiles: ['main.tex'],
                contentHash: 'abc12345',
              },
            ];
          case 'create_history_snapshot':
            return {
              id: 'snap-2',
              timestampMs: Date.now(),
              label: args.label || '手动保存里程碑',
              trigger: 'manual',
              fileCount: 3,
              changedFiles: ['main.tex'],
              contentHash: 'def67890',
            };
          case 'diff_history_snapshot':
            return [
              {
                file: 'main.tex',
                addedCount: 1,
                removedCount: 1,
                lines: [
                  { kind: 'context', oldLine: 1, newLine: 1, text: '% !TEX program = xelatex' },
                  { kind: 'removed', oldLine: 13, newLine: null, text: '\\section{旧引言}' },
                  { kind: 'added', oldLine: null, newLine: 13, text: '\\section{引言}' },
                ],
              },
            ];
          case 'git_status':
          case 'git_init':
          case 'git_stage':
          case 'git_commit':
            return {
              gitAvailable: true,
              isRepo: true,
              branch: 'main',
              ahead: 0,
              behind: 0,
              remotes: ['origin'],
              changes: [
                { path: 'main.tex', status: 'M', staged: false, unstaged: true },
              ],
            };
          case 'git_log':
            return [
              {
                hash: 'a1b2c3d4e5f6',
                shortHash: 'a1b2c3d',
                author: 'MyLaTeX Author',
                relativeDate: '5 minutes ago',
                message: 'Initial LaTeX draft',
              },
            ];
          case 'git_diff_file':
            return {
              file: args.relPath || 'main.tex',
              addedCount: 1,
              removedCount: 0,
              lines: [
                { kind: 'context', oldLine: 1, newLine: 1, text: '% !TEX program = xelatex' },
                { kind: 'added', oldLine: null, newLine: 2, text: '% Updated abstract' },
              ],
            };
          case 'detect_zotero_sources':
            return [
              {
                kind: 'sqlite',
                label: '本机 Zotero 离线文献库 (zotero.sqlite)',
                path: '/Users/demo/Zotero/zotero.sqlite',
                itemCount: 2,
              },
            ];
          case 'query_zotero_library':
            return [
              {
                id: 'Z1',
                citeKey: 'vaswani2017attention',
                entryType: 'inproceedings',
                title: 'Attention Is All You Need',
                authors: 'Vaswani, Ashish and Shazeer, Noam',
                year: '2017',
                venue: 'NeurIPS',
                doi: '10.5555/3295222.3295349',
                url: '',
                bibtex: '@inproceedings{vaswani2017attention,\n  title={Attention Is All You Need},\n  year={2017}\n}',
              },
              {
                id: 'Z2',
                citeKey: 'hollmann2025tabpfn',
                entryType: 'article',
                title: 'Accurate predictions on small data with a tabular foundation model',
                authors: 'Hollmann, Noah',
                year: '2025',
                venue: 'Nature',
                doi: '',
                url: '',
                bibtex: '@article{hollmann2025tabpfn,\n  title={Accurate predictions on small data with a tabular foundation model},\n  year={2025}\n}',
              },
            ];
          case 'sync_zotero_entries_to_bib':
            return (args.entries || []).length;
          case 'get_ai_config':
            return {
              activeProvider: 'gemini',
              openaiApiKey: 'sk-test-openai-demo',
              openaiBaseUrl: 'https://api.openai.com/v1',
              openaiModel: '',
              openaiFastMode: false,
              openaiReasoningEffort: 'auto',
              geminiApiKey: 'AIzaSy-test-gemini-demo',
              geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
              geminiModel: '',
              geminiThinkingLevel: 'auto',
              temperature: 0.3,
            };
          case 'save_ai_config':
            return args.config;
          case 'fetch_ai_models':
            return args.provider === 'openai'
              ? [
                  { id: 'gpt-5', label: 'gpt-5' },
                  { id: 'gpt-5-mini', label: 'gpt-5-mini' },
                  { id: 'o4-mini', label: 'o4-mini' },
                  { id: 'gpt-4.1', label: 'gpt-4.1' },
                ]
              : [
                  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
                  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
                ];
          case 'test_ai_connection':
            return {
              ok: true,
              provider: args.provider,
              latencyMs: 142,
              message: '连接成功 (142ms) · 可用 4 个模型',
            };
          case 'run_ai_chat':
            return {
              provider: args.request?.providerOverride || 'gemini',
              model:
                args.request?.modelOverride ||
                (args.request?.providerOverride === 'openai' ? 'gpt-5' : 'gemini-2.5-pro'),
              fastMode: Boolean(args.request?.openaiFastModeOverride),
              content:
                '已完成学术润色，保持全部 LaTeX 引用与数学命令不变：\n\n```latex\nWe present an offline, publication-grade \\LaTeX{} studio with \\cite{knuth1984texbook} support and zero-flicker preview.\n```',
            };
          case 'analyze_arxiv_readiness':
            return {
              mainFile: 'main.tex',
              totalFiles: 5,
              referencedFiles: ['main.tex', 'sections/experiments.tex', 'references.bib'],
              unusedFiles: ['figures/unused-draft.png'],
              totalSizeBytes: 184320,
              bblFound: true,
              bblPath: '/tmp/main.bbl',
              usesBibliography: true,
              commentLineCount: 12,
              needsPdfoutput: true,
              warnings: [],
            };
          case 'list_plugins':
          case 'save_plugin':
          case 'delete_plugin':
            return [
              {
                id: 'builtin-top-venue-macros',
                name: '顶会论文快捷宏包 (IEEE / NeurIPS / ICLR)',
                version: '1.0.0',
                author: 'MyLaTeX Team',
                description: '提供定理、证明、伪代码算法块、双栏跨页图补全。',
                enabled: true,
                builtin: true,
                snippets: [
                  { trigger: '\\thm', label: 'Theorem 定理环境', description: '定理块', body: '\\begin{theorem}\n\\end{theorem}' },
                ],
                transforms: [],
              },
              {
                id: 'builtin-latex-formatter',
                name: 'LaTeX 源码智能缩进与清理器',
                version: '1.0.0',
                author: 'MyLaTeX Team',
                description: '自动清理行尾空白与多余空行。',
                enabled: true,
                builtin: true,
                snippets: [],
                transforms: [{ name: '清除行尾空格', pattern: '(?m)[ \\t]+$', replacement: '' }],
              },
            ];
          case 'list_templates':
            return [
              {
                id: 'springer-nature',
                name: 'Springer Nature 官方期刊模板',
                category: 'Nature / Science',
                engine: 'pdflatex',
                description: '原版内置 Springer Nature 官方 sn-jnl.cls (v3.1) 与 sn-nature/sn-mathphys-num/sn-basic.bst。',
                tags: ['官方原版', 'sn-jnl v3.1', 'Nature'],
                accent: '#b91c1c',
              },
              {
                id: 'science',
                name: 'Science (AAAS) 官方期刊模板',
                category: 'Nature / Science',
                engine: 'pdflatex',
                description: '原版内置 AAAS Science 官方 scicite.sty 与 Science.bst。',
                tags: ['官方原版', 'scicite.sty', 'AAAS'],
                accent: '#0f766e',
              },
              {
                id: 'neurips',
                name: 'NeurIPS 2025 官方模板 (CCF-A · AI)',
                category: 'CCF-A 顶会',
                engine: 'pdflatex',
                description: '原版内置 media.neurips.cc 官方 neurips_2025.sty。',
                tags: ['官方原版', 'neurips_2025', 'CCF-A'],
                accent: '#4f46e5',
              },
              {
                id: 'icml',
                name: 'ICML 2025 官方模板 (CCF-A · AI)',
                category: 'CCF-A 顶会',
                engine: 'pdflatex',
                description: '原版内置 media.icml.cc 官方 icml2025.sty 与 icml2025.bst。',
                tags: ['官方原版', 'icml2025', 'CCF-A'],
                accent: '#2563eb',
              },
              {
                id: 'iclr',
                name: 'ICLR 2026 官方模板 (AI 顶会)',
                category: 'CCF-A 顶会',
                engine: 'pdflatex',
                description: '原版内置官方 iclr2026_conference.sty 与 math_commands.tex。',
                tags: ['官方原版', 'iclr2026', 'AI'],
                accent: '#6366f1',
              },
              {
                id: 'cvpr',
                name: 'CVPR / ICCV 官方模板 (CCF-A · CV)',
                category: 'CCF-A 顶会',
                engine: 'pdflatex',
                description: '原版内置 cvpr-org/author-kit 官方 cvpr.sty 与 ieeenat_fullname.bst。',
                tags: ['官方原版', 'cvpr.sty', 'CCF-A'],
                accent: '#0284c7',
              },
              {
                id: 'acm-sigconf',
                name: 'ACM 顶会 (SIGCOMM / SOSP / CHI)',
                category: 'CCF-A 顶会',
                engine: 'pdflatex',
                description: '基于官方 CTAN acmart.cls (sigconf) 与 ACM-Reference-Format.bst。',
                tags: ['官方 CTAN', 'acmart.cls', 'CCF-A'],
                accent: '#0891b2',
              },
              {
                id: 'ieee-tpami',
                name: 'IEEE TPAMI / TIP / TC / TON 顶刊',
                category: 'CCF-A 顶刊',
                engine: 'pdflatex',
                description: '基于官方 CTAN IEEEtran.cls (journal) 与 IEEEtran.bst。',
                tags: ['官方 CTAN', 'IEEEtran.cls', 'CCF-A'],
                accent: '#1d4ed8',
              },
              {
                id: 'elsevier-ai',
                name: 'Elsevier Artificial Intelligence 顶刊',
                category: 'CCF-A 顶刊',
                engine: 'pdflatex',
                description: '基于官方 CTAN elsarticle.cls 与 elsarticle-num.bst。',
                tags: ['官方 CTAN', 'elsarticle.cls', 'CCF-A'],
                accent: '#ea580c',
              },
            ];
          case 'lookup_missing_package':
            return {
              filename: 'siunitx.sty',
              packageName: 'siunitx',
              description: 'A comprehensive (SI) units package',
            };
          case 'lsp_start':
            return {
              available: true,
              running: true,
              binaryPath: '/opt/homebrew/bin/texlab',
              version: 'texlab 5.26.0',
            };
          case 'lsp_references':
            return [
              { file: 'main.tex', line: 14, column: 8, preview: '\\label{sec:intro}' },
              { file: 'sections/experiments.tex', line: 3, column: 6, preview: '见第 \\ref{sec:intro} 节' },
            ];
          case 'lsp_rename':
            return { modifiedFiles: ['main.tex'], totalEdits: 2 };
          case 'save_project_binary_file':
            return null;
          case 'create_starter_project':
          case 'open_project':
            return projectInfo;
          case 'index_project':
            return projectIndex;
          case 'read_text_file':
            return filesMap[args.relPath] ?? '';
          case 'write_text_file':
            filesMap[args.relPath] = args.content;
            return null;
          case 'read_binary_file':
            return b64ToBuf(pdfBase64);
          case 'read_project_binary_file':
            return b64ToBuf(pngBase64);
          case 'compile_project':
            return {
              success: true,
              exitCode: 0,
              pdfPath: '/tmp/main.pdf',
              logPath: '/tmp/main.log',
              rawLog:
                '=== TeX Log ===\n(./main.tex\nLaTeX Warning: Reference `sec:missing` on page 1 undefined on input line 15.\nOverfull \\hbox (6.2pt too wide) in paragraph at lines 18--20\nOutput written on main.pdf (2 pages).\n',
              diagnostics: [
                {
                  id: 'diag-1',
                  severity: 'warning',
                  file: 'main.tex',
                  line: 15,
                  message: "Reference `sec:missing' on page 1 undefined on input line 15.",
                  rawExcerpt: "LaTeX Warning: Reference `sec:missing' on page 1 undefined on input line 15.",
                  hint: '交叉引用标签 `sec:missing` 未定义：请检查对应的 \\label{sec:missing} 是否拼写一致。',
                  category: 'LaTeX',
                },
                {
                  id: 'diag-2',
                  severity: 'info',
                  file: 'main.tex',
                  line: 18,
                  message: 'Overfull \\hbox (6.2pt too wide) in paragraph at lines 18--20',
                  rawExcerpt: 'Overfull \\hbox (6.2pt too wide) in paragraph at lines 18--20',
                  hint: '排版盒子溢出/过松：可适当调整断词、公式换行或表格宽度。',
                  category: 'Layout',
                },
              ],
              errorCount: 0,
              warningCount: 1,
              elapsedMs: 420,
              engineUsed: args.request?.engine || 'xelatex',
              pdfVersion: Date.now(),
            };
          case 'synctex_forward':
            return {
              page: 1,
              x: 90,
              y: 165,
              rects: [{ page: 1, x: 90, y: 165, width: 320, height: 18 }],
            };
          case 'synctex_inverse':
            return { file: 'main.tex', line: 15, column: 1 };
          case 'search_in_project':
            return [
              { file: 'main.tex', line: 15, column: 10, lineText: '欢迎使用 MyLaTeX，行内公式 $E = mc^2$' },
              { file: 'sections/experiments.tex', line: 3, column: 12, lineText: '实验结果表明本地离线编译零超时。' },
            ];
          case 'run_word_count':
            return {
              wordsText: 1280,
              wordsHeaders: 42,
              wordsCaptions: 68,
              mathInlines: 12,
              mathDisplays: 5,
              rawOutput: 'Words in text: 1280\nWords in headers: 42\nWords outside text: 68',
            };
          default:
            return null;
        }
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener() {},
    };
  }, { pdfBase64, pngBase64: TINY_PNG_B64 });

  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  console.log(`\n=== Running Comprehensive Orca UI & Smooth PDF Zoom Audit (${roundName}) ===\n`);
  await page.goto(serverUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  // Screenshot 1: Orca Welcome Screen (Light Default!)
  await page.screenshot({ path: path.join(screenshotDir, '01-welcome-light.png') });

  const welcomeLightCheck = await page.evaluate(() => {
    const getBg = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).backgroundColor : null;
    };
    return {
      theme: document.documentElement.dataset.theme,
      hasLegacyActivityBar: Boolean(document.querySelector('.vsc-activitybar')),
      headerBg: getBg('.orca-header'),
      welcomeBg: getBg('.orca-welcome'),
      footerBg: getBg('.orca-footer'),
    };
  });
  check(
    'Orca UI Default Light: Launches in clean Light theme with zero legacy Activity Bar',
    welcomeLightCheck.theme === 'light' &&
      !welcomeLightCheck.hasLegacyActivityBar &&
      luminance(parseRgb(welcomeLightCheck.headerBg)) > 0.85 &&
      luminance(parseRgb(welcomeLightCheck.welcomeBg)) > 0.85 &&
      luminance(parseRgb(welcomeLightCheck.footerBg)) > 0.85,
    JSON.stringify(welcomeLightCheck)
  );

  // Open Official Top-Journal & CCF-A Template Gallery Modal from Welcome Screen
  await page.getByText('官方顶刊与 CCF-A 模板库').click();
  await page.waitForTimeout(200);
  const galleryText = await page.locator('.modal-box').innerText();
  const galleryCurated =
    galleryText.includes('Springer Nature 官方期刊模板') &&
    galleryText.includes('sn-jnl v3.1') &&
    galleryText.includes('Science (AAAS) 官方期刊模板') &&
    galleryText.includes('NeurIPS 2025 官方模板') &&
    galleryText.includes('IEEE TPAMI / TIP / TC / TON 顶刊') &&
    !galleryText.includes('Beamer') &&
    !galleryText.includes('个人简历') &&
    !galleryText.includes('实验报告');
  check(
    'Official Template Gallery: Contains Springer Nature sn-jnl, Science & CCF-A official styles only',
    galleryCurated
  );
  // Test custom target directory + folder name inside Template Gallery!
  await page.locator('input[aria-label="模板生成位置"]').fill('/Users/demo/Desktop/MyPapers');
  await page.locator('input[aria-label="项目文件夹名称"]').fill('Nature-2026-Draft');
  await page.waitForTimeout(100);
  const customPreviewVisible = await page
    .locator('.modal-box')
    .getByText('/Users/demo/Desktop/MyPapers/Nature-2026-Draft')
    .isVisible();
  check('Template Gallery Custom Output Path: Shows live target path & folder name input', customPreviewVisible);
  await page.screenshot({ path: path.join(screenshotDir, '02-template-gallery-light.png') });
  // Test category filter inside gallery
  await page.locator('.modal-box').getByRole('button', { name: 'CCF-A 顶刊' }).click();
  await page.waitForTimeout(120);
  const journalOnlyOk =
    (await page.locator('.modal-box').getByText('IEEE TPAMI / TIP / TC / TON 顶刊').isVisible()) &&
    !(await page.locator('.modal-box').getByText('Springer Nature 官方期刊模板').isVisible());
  check('Template Gallery Filter: Category pill filters strictly to CCF-A 顶刊', journalOnlyOk);
  // Click 创建并打开 to verify custom targetDir is forwarded to create_starter_project!
  await page.locator('.modal-box').getByText('IEEE TPAMI / TIP / TC / TON 顶刊').click();
  await page.locator('input[aria-label="项目文件夹名称"]').fill('TPAMI-Custom');
  await page.locator('.modal-box').getByRole('button', { name: '创建并打开' }).click();
  await page.waitForSelector('.pdf-page-canvas', { timeout: 10000 });
  await page.waitForTimeout(800);
  const customTargetForwarded = await page.evaluate(() =>
    (window.__AUDIT_CALLS__ || []).some(
      (c) =>
        c.cmd === 'create_starter_project' &&
        c.args?.targetDir === '/Users/demo/Desktop/MyPapers/TPAMI-Custom'
    )
  );
  check(
    'Template Creation Custom Path: Forwards user-specified targetDir to backend cleanly',
    customTargetForwarded
  );
  await page.screenshot({ path: path.join(screenshotDir, '03-workspace-light.png') });

  // CHECK: Code Space Typography, Tight Line-Number Gutter Gap & Orca Layout Balance
  const uiMetrics = await page.evaluate(() => {
    const fsPx = (sel) => {
      const el = document.querySelector(sel);
      return el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    };
    const hPx = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect().height : 0;
    };
    const headers = Array.from(document.querySelectorAll('.orca-pane-header')).map((el) =>
      Math.round(el.getBoundingClientRect().height)
    );
    const lineNumEl = document.querySelector('.cm-lineNumbers .cm-gutterElement:nth-child(2)') || document.querySelector('.cm-lineNumbers');
    const firstLine = document.querySelector('.cm-line');
    let gutterToCodeGap = 999;
    if (lineNumEl && firstLine) {
      const range = document.createRange();
      const textNode = firstLine.firstChild;
      if (textNode) {
        range.setStart(textNode, 0);
        range.setEnd(textNode, Math.min(1, textNode.textContent?.length || 0));
        const textRect = range.getBoundingClientRect();
        const lnRect = lineNumEl.getBoundingClientRect();
        gutterToCodeGap = Math.round(textRect.left - lnRect.right);
      }
    }
    const segBtns = Array.from(document.querySelectorAll('.orca-seg-btn')).map((el) =>
      Math.round(el.getBoundingClientRect().top)
    );
    const segSingleRow = segBtns.length === 5 && new Set(segBtns).size === 1;
    return {
      body: fsPx('body'),
      editor: fsPx('.cm-editor'),
      gutterToCodeGap,
      hasLintGutter: Boolean(document.querySelector('.cm-gutter-lint')),
      treeRow: fsPx('.orca-tree-row'),
      treeRowHeight: Math.round(hPx('.orca-tree-row')),
      footerHeight: Math.round(hPx('.orca-footer')),
      headerHeight: Math.round(hPx('.orca-header')),
      sidebarWidth: Math.round(document.querySelector('.orca-sidebar')?.getBoundingClientRect().width || 0),
      segSingleRow,
      paneHeaders: headers,
      sidebarBg: getComputedStyle(document.querySelector('.orca-sidebar')).backgroundColor,
      footerBg: getComputedStyle(document.querySelector('.orca-footer')).backgroundColor,
    };
  });
  check(
    'Code Space Typography: Compact crisp 13.5px editor font & readable 14px UI body',
    uiMetrics.body >= 14 && uiMetrics.editor === 13.5,
    `body=${uiMetrics.body}px, editor=${uiMetrics.editor}px`
  );
  check(
    'Code Space Tight Gutter: Line numbers sit snug beside code (<=18px gap, zero empty lint gutter)',
    !uiMetrics.hasLintGutter && uiMetrics.gutterToCodeGap >= 8 && uiMetrics.gutterToCodeGap <= 18,
    `gap=${uiMetrics.gutterToCodeGap}px, hasLintGutter=${uiMetrics.hasLintGutter}`
  );
  check(
    'Orca Layout Alignment: Matching 40px headers, single-row 5-tab sidebar, quiet neutral surfaces',
    uiMetrics.paneHeaders.length === 2 &&
      Math.abs(uiMetrics.paneHeaders[0] - uiMetrics.paneHeaders[1]) <= 1 &&
      uiMetrics.segSingleRow &&
      luminance(parseRgb(uiMetrics.sidebarBg)) > 0.85 &&
      luminance(parseRgb(uiMetrics.footerBg)) > 0.85,
    JSON.stringify(uiMetrics)
  );

  // Light-mode Codex-Style Docked Right AI Sidebar Snapshot & Live Model + OpenAI Fast Mode Check!
  await page.locator('button[title^="显示/隐藏右侧 AI 助手侧栏"]').click();
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(screenshotDir, '03b-ai-codex-empty-light.png') });
  // Switch to OpenAI, verify live model picker populated, pick model + reasoning effort + toggle ⚡ 极速模式!
  await page.locator('.orca-ai-sidebar .orca-mode-btn', { hasText: 'OpenAI' }).click();
  await page.waitForTimeout(200);
  await page.locator('select[aria-label="选择模型"]').selectOption('gpt-5');
  await page.locator('select[aria-label="OpenAI 推理强度"]').selectOption('high');
  await page.locator('.orca-codex-fast-btn').click(); // auto -> priority (极速)
  await page.waitForTimeout(140);
  await page.locator('.orca-codex-textarea').fill('帮我把第一段学术润色成顶会风格');
  await page.locator('button[title="发送 (⌘↵)"]').click();
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(screenshotDir, '03c-ai-codex-chat-light.png') });
  const lightCodexOk = await page.evaluate(() => {
    const sidebar = document.querySelector('.orca-ai-sidebar');
    if (!sidebar) return { ok: false };
    const text = sidebar.innerText || '';
    const bg = getComputedStyle(sidebar).backgroundColor;
    const hasCodeCard = Boolean(sidebar.querySelector('.orca-chat-code-block'));
    const hasFastBtnOn = Boolean(sidebar.querySelector('.orca-codex-fast-btn.fast-on'));
    const lastChatCall = [...(window.__AUDIT_CALLS__ || [])]
      .reverse()
      .find((c) => c.cmd === 'run_ai_chat');
    const req = lastChatCall?.args?.request || {};
    const hasOldTaskPills = text.includes('公式生成') || text.includes('AI 智能学术润色');
    return {
      ok: true,
      bg,
      hasCodeCard,
      hasFastBtnOn,
      modelSent: req.modelOverride,
      fastSent: req.openaiFastModeOverride,
      effortSent: req.openaiReasoningEffortOverride,
      hasFlexJargon: text.includes('省钱') || text.includes('服务层级'),
      hasOldTaskPills,
    };
  });
  check(
    'Codex-Style AI Sidebar (Light): Live API model picker + native Codex Fast toggle + reasoning effort',
    lightCodexOk.ok &&
      lightCodexOk.hasCodeCard &&
      lightCodexOk.hasFastBtnOn &&
      lightCodexOk.modelSent === 'gpt-5' &&
      lightCodexOk.fastSent === true &&
      lightCodexOk.effortSent === 'high' &&
      !lightCodexOk.hasFlexJargon &&
      !lightCodexOk.hasOldTaskPills &&
      luminance(parseRgb(lightCodexOk.bg)) > 0.85,
    JSON.stringify(lightCodexOk)
  );
  // Click Insert inside code block and verify insertion into editor + centered toast never overlaps AI composer
  await page.locator('.orca-chat-code-bar').getByRole('button', { name: '插入' }).click();
  await page.waitForTimeout(160);
  const aiInsertedOk = (await page.locator('.cm-content').innerText()).includes('publication-grade');
  const toastNoOverlap = await page.evaluate(() => {
    const toast = document.querySelector('.toast-banner');
    const composer = document.querySelector('.orca-codex-input-box');
    if (!toast || !composer) return true;
    const t = toast.getBoundingClientRect();
    const c = composer.getBoundingClientRect();
    const horizOverlap = t.left < c.right && t.right > c.left;
    const vertOverlap = t.top < c.bottom && t.bottom > c.top;
    return !(horizOverlap && vertOverlap);
  });
  check(
    'Codex-Style AI Sidebar: 1-click Insert applies LaTeX & centered toast never covers AI composer',
    aiInsertedOk && toastNoOverlap,
    `inserted=${aiInsertedOk}, toastNoOverlap=${toastNoOverlap}`
  );
  await page.locator('button[title^="收起右侧 AI 侧栏"]').click();
  await page.waitForTimeout(320);

  // =========================================================================
  // SMOOTH 60fps PDF ZOOM & GENTLE SENSITIVITY SUITE
  // =========================================================================
  const readScales = () =>
    page.evaluate(() => {
      const el = document.querySelector('.orca-pdf-scroll');
      return {
        display: parseFloat(el?.getAttribute('data-display-scale') || '0'),
        render: parseFloat(el?.getAttribute('data-render-scale') || '0'),
      };
    });

  const beforePinch = await readScales();

  // Simulate a smooth 60fps MacBook trackpad pinch burst: 5 small wheel ticks (deltaY = -4)
  const midBurstScales = await page.evaluate(async () => {
    const el = document.querySelector('.orca-pdf-scroll');
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    for (let i = 0; i < 5; i++) {
      el.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4,
          ctrlKey: true,
          clientX: cx,
          clientY: cy,
          bubbles: true,
          cancelable: true,
        })
      );
      await new Promise((r) => setTimeout(r, 12));
    }
    return {
      display: parseFloat(el.getAttribute('data-display-scale') || '0'),
      render: parseFloat(el.getAttribute('data-render-scale') || '0'),
    };
  });

  const pinchGainPct = ((midBurstScales.display - beforePinch.display) / beforePinch.display) * 100;
  check(
    'PDF Smooth Zoom (Trackpad Pinch Sensitivity): 5 pinch ticks scale gently (+3%..+12%, never jumpy)',
    pinchGainPct >= 3 && pinchGainPct <= 12,
    `${(beforePinch.display * 100).toFixed(1)}% -> ${(midBurstScales.display * 100).toFixed(1)}% (+${pinchGainPct.toFixed(1)}%)`
  );
  check(
    'PDF Smooth Zoom (Zero-Stutter Two-Stage): displayScale updates instantly while renderScale stays debounced',
    Math.abs(midBurstScales.display - beforePinch.display) > 0.02 &&
      Math.abs(midBurstScales.render - beforePinch.render) < 0.005,
    `during burst: display=${midBurstScales.display}, render=${midBurstScales.render}`
  );

  // After 280ms debounce settles, renderScale must catch up cleanly for crisp HiDPI text
  await page.waitForTimeout(280);
  const afterSettle = await readScales();
  check(
    'PDF Smooth Zoom (Crisp HiDPI Settle): renderScale catches up after pinch settles',
    Math.abs(afterSettle.render - afterSettle.display) < 0.005,
    `settled: display=${afterSettle.display}, render=${afterSettle.render}`
  );

  // Simulate 1 mouse wheel notch (Ctrl + wheel, deltaY = -100) -> gentle ~6-9% step
  await page.evaluate(() => {
    const el = document.querySelector('.orca-pdf-scroll');
    const rect = el.getBoundingClientRect();
    el.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -100,
        ctrlKey: true,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true,
        cancelable: true,
      })
    );
  });
  await page.waitForTimeout(60);
  const afterMouseWheel = (await readScales()).display;
  const wheelGainPct = ((afterMouseWheel - afterSettle.display) / afterSettle.display) * 100;
  check(
    'PDF Smooth Zoom (Mouse Ctrl+Wheel): Single wheel notch scales gently (+4%..+11%)',
    wheelGainPct >= 4 && wheelGainPct <= 11,
    `+${wheelGainPct.toFixed(1)}%`
  );

  // Restore Fit-Width and test gentle +10% button step
  await page.locator('button[title="适应宽度"]').click();
  await page.waitForTimeout(260);
  const fitScales = await readScales();
  await page.locator('button[title="放大 (+10%)"]').click();
  await page.waitForTimeout(50);
  const plusOneScales = await readScales();
  const plusDeltaPct = Math.round((plusOneScales.display - fitScales.display) * 100);
  check(
    'PDF Smooth Zoom (Button +10%): Gentle +10% step from Fit-Width',
    plusDeltaPct >= 8 && plusDeltaPct <= 12,
    `${Math.round(fitScales.display * 100)}% -> ${Math.round(plusOneScales.display * 100)}% (+${plusDeltaPct}%)`
  );

  // Zoom to ~210% and verify ZERO left-edge clipping & full right-edge reachability
  for (let i = 0; i < 10; i++) {
    await page.locator('button[title="放大 (+10%)"]').click();
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(500);
  const highScales = await readScales();
  await page.screenshot({ path: path.join(screenshotDir, '04-pdf-zoomed-light.png') });

  const zoomGeom = await page.evaluate(() => {
    const container = document.querySelector('.orca-pdf-scroll');
    const firstPage = document.querySelector('.pdf-page-wrapper');
    if (!container || !firstPage) return null;

    container.scrollLeft = 0;
    const cRect = container.getBoundingClientRect();
    const pRectLeft = firstPage.getBoundingClientRect();

    const maxScroll = container.scrollWidth - container.clientWidth;
    container.scrollLeft = maxScroll;
    const pRectRight = firstPage.getBoundingClientRect();
    container.scrollLeft = 0;

    return {
      clientWidth: container.clientWidth,
      scrollWidth: container.scrollWidth,
      containerLeft: Math.round(cRect.left),
      containerRight: Math.round(cRect.right),
      pageLeftAtScroll0: Math.round(pRectLeft.left),
      pageRightAtMaxScroll: Math.round(pRectRight.right),
    };
  });
  check(
    'PDF Zoom (High 200%+): ZERO left-edge clipping & full right-edge reachability',
    Boolean(
      zoomGeom &&
        zoomGeom.scrollWidth > zoomGeom.clientWidth &&
        zoomGeom.pageLeftAtScroll0 >= zoomGeom.containerLeft - 1 &&
        zoomGeom.pageRightAtMaxScroll <= zoomGeom.containerRight + 2
    ),
    `zoom=${Math.round(highScales.display * 100)}%, geom=${JSON.stringify(zoomGeom)}`
  );

  // Zoom out below pane width -> narrow page stays horizontally centered
  await page.locator('button[title="适应宽度"]').click();
  await page.waitForTimeout(250);
  await page.locator('button[title="缩小 (-10%)"]').click();
  await page.locator('button[title="缩小 (-10%)"]').click();
  await page.waitForTimeout(300);
  const centerGeom = await page.evaluate(() => {
    const container = document.querySelector('.orca-pdf-scroll');
    const firstPage = document.querySelector('.pdf-page-wrapper');
    if (!container || !firstPage) return null;
    const c = container.getBoundingClientRect();
    const p = firstPage.getBoundingClientRect();
    return {
      centerDiff: Math.round(Math.abs((p.left + p.right) / 2 - (c.left + c.right) / 2)),
      pageWidth: Math.round(p.width),
      containerWidth: Math.round(c.width),
    };
  });
  check(
    'PDF Zoom (Low): Narrow page remains horizontally centered',
    Boolean(centerGeom && centerGeom.pageWidth < centerGeom.containerWidth && centerGeom.centerDiff < 12),
    JSON.stringify(centerGeom)
  );
  await page.locator('button[title="适应宽度"]').click();
  await page.waitForTimeout(280);

  // =========================================================================
  // EDITOR, IMAGE PREVIEW, SYNCTEX, DRAWER & THEME CONSISTENCY
  // =========================================================================
  const beforeFont = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cm-editor')).fontSize));
  await page.keyboard.press('Meta+=');
  await page.waitForTimeout(120);
  const biggerFont = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cm-editor')).fontSize));
  await page.keyboard.press('Meta+0');
  await page.waitForTimeout(120);
  const resetFont = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cm-editor')).fontSize));
  check(
    'Editor Font Zoom: Cmd+= enlarges and Cmd+0 resets to 13.5px',
    biggerFont === beforeFont + 1 && resetFont === 13.5,
    `${beforeFont}px -> ${biggerFont}px -> ${resetFont}px`
  );

  // Image Preview Tab
  await page.getByText('architecture-diagram-very-long-name.png').click();
  await page.waitForTimeout(200);
  const imgRendered = await page.locator('.orca-editor-pane img').isVisible();
  check('Image Tab: Clicking PNG in Explorer shows clean image preview', imgRendered);
  await page.locator('.orca-tabs-strip').getByText('main.tex').click();
  await page.waitForTimeout(180);

  // Word Count modal from quiet footer
  await page.locator('.orca-footer').getByText('字数统计').click();
  await page.waitForTimeout(180);
  const wcOpen = await page.locator('.modal-box').isVisible();
  check('Word Count Modal: Opens from quiet Orca footer with texcount stats', wcOpen);
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(150);

  // Brand menu keeps project open
  await page.locator('.orca-brand-pill').click();
  await page.waitForTimeout(150);
  const stillInWorkspace = await page.locator('.orca-editor-pane').isVisible();
  check('Orca Header: Clicking project pill opens menu without closing workspace', stillInWorkspace);
  await page.locator('.orca-brand-pill').click();
  await page.waitForTimeout(120);

  // SyncTeX Forward & Inverse
  await page.locator('button[title^="SyncTeX 正向跳转"]').click();
  await page.waitForTimeout(280);
  const syncBoxCount = await page.locator('.pdf-synctex-box').count();
  check('SyncTeX Forward: Highlight box renders on PDF page', syncBoxCount >= 1, `boxes=${syncBoxCount}`);

  await page.locator('.pdf-page-wrapper').first().dblclick({ position: { x: 120, y: 180 } });
  await page.waitForTimeout(200);
  const inverseCalled = await page.evaluate(() =>
    window.__AUDIT_CALLS__.some((c) => c.cmd === 'synctex_inverse')
  );
  check('SyncTeX Inverse: Double-clicking PDF triggers synctex_inverse', inverseCalled);

  // Bottom Drawer (Cmd+J) + CodeMirror Search (Cmd+F) in Light Mode
  await page.keyboard.press('Meta+j');
  await page.waitForTimeout(220);
  const drawerVisible = await page.locator('.orca-bottom-drawer').isVisible();
  const pdfStillVisible = await page.locator('.orca-pdf-pane').isVisible();
  check('Bottom Drawer (Cmd+J): Opens while PDF preview stays visible', drawerVisible && pdfStillVisible);

  await page.locator('.cm-content').click();
  await page.keyboard.press('Meta+f');
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(screenshotDir, '05-editor-search-drawer-light.png') });

  // Switch to Orca Dark Theme & verify EVERY surface including CodeMirror search panel!
  await page.locator('button[title="切换至深色外观"]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, '06-workspace-dark-search-drawer.png') });

  const darkSurfaceCheck = await page.evaluate(() => {
    const getBg = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).backgroundColor : null;
    };
    return {
      theme: document.documentElement.dataset.theme,
      headerBg: getBg('.orca-header'),
      sidebarBg: getBg('.orca-sidebar'),
      editorBg: getBg('.cm-editor'),
      drawerBg: getBg('.orca-bottom-drawer'),
      footerBg: getBg('.orca-footer'),
      cmSearchPanelBg: getBg('.cm-panels'),
      cmSearchBtnBg: getBg('.cm-button'),
    };
  });
  const allDarkSurfacesValid =
    darkSurfaceCheck.theme === 'dark' &&
    luminance(parseRgb(darkSurfaceCheck.headerBg)) < 0.2 &&
    luminance(parseRgb(darkSurfaceCheck.sidebarBg)) < 0.2 &&
    luminance(parseRgb(darkSurfaceCheck.editorBg)) < 0.2 &&
    luminance(parseRgb(darkSurfaceCheck.drawerBg)) < 0.2 &&
    luminance(parseRgb(darkSurfaceCheck.footerBg)) < 0.2 &&
    luminance(parseRgb(darkSurfaceCheck.cmSearchPanelBg)) < 0.25 &&
    luminance(parseRgb(darkSurfaceCheck.cmSearchBtnBg)) < 0.35;
  check(
    'Orca Dark Theme Completeness: Header, sidebar, editor, CM search, drawer & footer all smoothly dark',
    allDarkSurfacesValid,
    JSON.stringify(darkSurfaceCheck)
  );

  // Close CM search
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);

  // Segmented Sidebar: Search & Bibliography & Outline
  await page.locator('.orca-seg-btn', { hasText: '搜索' }).click();
  await page.waitForTimeout(180);
  await page.locator('.orca-sidebar input').fill('MyLaTeX');
  await page.waitForTimeout(320);
  const searchRows = await page.locator('.orca-sidebar .orca-tree-row').count();
  check('Segmented Sidebar Search: Displays clickable cross-file matches', searchRows >= 2, `matches=${searchRows}`);
  await page.screenshot({ path: path.join(screenshotDir, '07-search-panel-dark.png') });

  await page.locator('.orca-seg-btn', { hasText: '文献' }).click();
  await page.waitForTimeout(180);
  const bibCount = await page.locator('.orca-sidebar').getByText('vaswani2017attention').count();
  check('Segmented Sidebar Bibliography: Displays parsed .bib entries', bibCount >= 1);
  await page.locator('.orca-sidebar').getByText('引用').first().click();
  await page.waitForTimeout(150);
  const insertedCite = await page.locator('.cm-content').innerText();
  check('Bibliography Insert: Clicking 引用 inserts \\cite{} into editor', insertedCite.includes('\\cite{'));

  await page.locator('.orca-seg-btn', { hasText: '大纲' }).click();
  await page.waitForTimeout(150);
  const outlineCount = await page.locator('.orca-sidebar .orca-tree-row').count();
  check('Segmented Sidebar Outline: Displays parsed document headings', outlineCount >= 3, `headings=${outlineCount}`);

  await page.locator('.orca-seg-btn', { hasText: '文件' }).click();
  await page.waitForTimeout(120);

  // Quick Open (Cmd+P)
  await page.keyboard.press('Meta+p');
  await page.waitForTimeout(180);
  const quickOpenVisible = await page.locator('.orca-quickopen-box').isVisible();
  check('Quick Open (Cmd+P): Opens file picker modal cleanly', quickOpenVisible);
  await page.screenshot({ path: path.join(screenshotDir, '08-quickopen-dark.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);

  // Runtime Manager & Offline Package Lookup Modal
  await page.locator('.orca-footer').getByText('内置 TeX Live 2026').click();
  await page.waitForTimeout(180);
  const rtModalVisible = await page.getByText('TeX 离线运行时 & 宏包管理中心').isVisible();
  await page.locator('.modal-box input').fill('siunitx.sty');
  await page.locator('.modal-box').getByText('离线查询').click();
  await page.waitForTimeout(180);
  const pkgResolved = await page.locator('.modal-box').getByText('A comprehensive (SI) units package').isVisible();
  check('Phase 2 Runtime Manager: Shows bundled offline TeX & resolves siunitx.sty offline', rtModalVisible && pkgResolved);
  await page.screenshot({ path: path.join(screenshotDir, '08b-runtime-manager-dark.png') });
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // texlab LSP indicator + Find References & Rename via Editor `⋯` menu
  const lspPillVisible = await page.locator('.orca-footer').getByText('LSP: texlab').isVisible();
  check('Phase 2 texlab LSP: Quiet footer shows active LSP: texlab', lspPillVisible);

  await page.locator('button[title="插入格式与 texlab 语言工具"]').click();
  await page.waitForTimeout(120);
  await page.getByText('查找全部引用 (⇧F12)').click();
  await page.waitForTimeout(200);
  const refRowVisible = await page.locator('.orca-bottom-drawer').getByText('sections/experiments.tex:3').isVisible();
  check('Phase 2 texlab LSP: Find References renders results in bottom drawer', refRowVisible);

  await page.locator('button[title="插入格式与 texlab 语言工具"]').click();
  await page.waitForTimeout(120);
  await page.getByText('跨文件重命名 (F2)').click();
  await page.waitForTimeout(150);
  const renameModalVisible = await page.getByText('跨文件重命名符号 (texlab F2)').isVisible();
  check('Phase 2 texlab LSP: Rename Symbol modal opens cleanly', renameModalVisible);
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // Clipboard Image Paste Modal
  await page.evaluate(() => {
    const cm = document.querySelector('.cm-content');
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const file = new File([bytes], 'screenshot.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    cm?.dispatchEvent(ev);
  });
  await page.waitForTimeout(220);
  const pasteModalVisible = await page.getByText('粘贴图片到项目并插入 figure').isVisible();
  check('Phase 2 Clipboard Image Paste: Opens figure modal on PNG paste', pasteModalVisible);
  await page.screenshot({ path: path.join(screenshotDir, '08c-paste-image-dark.png') });
  await page.getByText('保存图片并插入代码').click();
  await page.waitForTimeout(220);
  const savedImgCalled = await page.evaluate(() =>
    window.__AUDIT_CALLS__.some((c) => c.cmd === 'save_project_binary_file')
  );
  const editorHasFigure = (await page.locator('.cm-content').innerText()).includes('\\includegraphics');
  check('Phase 2 Clipboard Image Paste: Saves binary file & inserts \\begin{figure}', savedImgCalled && editorHasFigure);

  // Dual-screen detach button visible
  const detachBtnVisible = await page.locator('button[title="在独立双屏窗口中弹出 PDF 预览"]').isVisible();
  check('Phase 2 Dual-Screen PDF: Detach preview window button present', detachBtnVisible);

  // Settings Popover does not clip off right viewport edge
  await page.locator('button[title="编辑器与编译设置"]').click();
  await page.waitForTimeout(150);
  const settingsRect = await page.locator('.orca-popover.align-right').boundingBox();
  check(
    'Orca Settings Popover: Fits cleanly within window bounds',
    Boolean(settingsRect && settingsRect.x >= 0 && settingsRect.x + settingsRect.width <= 1440),
    JSON.stringify(settingsRect)
  );
  await page.locator('button[title="编辑器与编译设置"]').click();
  await page.waitForTimeout(120);

  // =========================================================================
  // PHASE 3 SUITE: Visual Mode, Table Editor, History Diff, Git, Zotero, ChkTeX
  // =========================================================================
  // 1. Lossless Code <-> Visual Mode Switch
  await page.locator('.orca-mode-btn', { hasText: '可视化' }).click();
  await page.waitForTimeout(250);
  const katexMathVisible = (await page.locator('.orca-vis-container .katex-display').count()) >= 1;
  check('Phase 3 Visual Mode: Renders lossless LaTeX headings & live KaTeX display math', katexMathVisible);
  await page.screenshot({ path: path.join(screenshotDir, '10-visual-mode-dark.png') });
  await page.locator('.orca-mode-btn', { hasText: '源码' }).click();
  await page.waitForTimeout(150);

  // 2. Visual Table Editor + Insert into LaTeX Source
  await page.locator('button[title="插入格式与 texlab 语言工具"]').click();
  await page.waitForTimeout(120);
  await page.getByText('可视化表格编辑器...').click();
  await page.waitForTimeout(200);
  const tblModalVisible = await page.getByText('可视化 LaTeX 表格编辑器').isVisible();
  await page.screenshot({ path: path.join(screenshotDir, '11-table-editor-dark.png') });
  await page.getByText('插入到文档').click();
  await page.waitForTimeout(200);
  const hasBooktabsInserted = (await page.locator('.cm-content').innerText()).includes('\\toprule');
  check('Phase 3 Visual Table Editor: Opens spreadsheet grid & inserts booktabs LaTeX table', tblModalVisible && hasBooktabsInserted);

  // 3. Local Version History & Diff Modal
  await page.locator('button[title="本地版本历史与 Diff 对比"]').click();
  await page.waitForTimeout(220);
  const histVisible = await page.getByText('投稿初稿里程碑').isVisible();
  const diffRowsVisible = (await page.locator('.orca-diff-row.added').count()) >= 1;
  check('Phase 3 Version History: Displays snapshots timeline & line-by-line Diff viewer', histVisible && diffRowsVisible);
  await page.screenshot({ path: path.join(screenshotDir, '12-history-diff-dark.png') });
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // 4. Built-in Git Panel in Segmented Sidebar
  await page.locator('.orca-seg-btn', { hasText: 'Git' }).click();
  await page.waitForTimeout(220);
  const gitCommitVisible = await page.locator('.orca-sidebar').getByText('Initial LaTeX draft').isVisible();
  check('Phase 3 Built-in Git Panel: Displays branch, working changes & commit log', gitCommitVisible);
  await page.screenshot({ path: path.join(screenshotDir, '13-git-panel-dark.png') });

  // 5. Offline Zotero Sync Modal (opened from Bibliography tab)
  await page.locator('.orca-seg-btn', { hasText: '文献' }).click();
  await page.waitForTimeout(150);
  await page.getByText('从本地 Zotero 离线同步').click();
  await page.waitForTimeout(300);
  const zoteroEntryVisible = await page.getByText('Accurate predictions on small data with a tabular foundation model').isVisible();
  await page.screenshot({ path: path.join(screenshotDir, '14-zotero-sync-dark.png') });
  await page.getByText('Accurate predictions on small data with a tabular foundation model').click();
  await page.waitForTimeout(100);
  await page.getByText('同步 1 条到 references.bib').click();
  await page.waitForTimeout(200);
  const zoteroSyncCalled = await page.evaluate(() =>
    window.__AUDIT_CALLS__.some((c) => c.cmd === 'sync_zotero_entries_to_bib')
  );
  check('Phase 3 Offline Zotero Sync: Detects local SQLite & merges selected BibTeX entries', zoteroEntryVisible && zoteroSyncCalled);

  // 6. ChkTeX + Offline Spellcheck Quick Fix + AI Diagnosis in Bottom Drawer
  await page.locator('.orca-drawer-tab', { hasText: '问题' }).click();
  await page.waitForTimeout(150);
  await page.locator('.orca-bottom-drawer').getByText(/ChkTeX·拼写/).click();
  await page.waitForTimeout(150);
  const quickFixBtnVisible = await page.locator('.orca-bottom-drawer').getByText('修正为 `MyLaTeX Studio`').isVisible();
  check('Phase 3 ChkTeX & Spellcheck: Renders lint warnings with 1-click Quick Fix button', quickFixBtnVisible);

  // =========================================================================
  // PHASE 4 SUITE: AI (OpenAI + Google AI Studio), arXiv Packager, Math Panel, Keybindings & Plugins
  // =========================================================================
  // 1. Docked Full-Height Right Codex-Style AI Sidebar (Dark Mode) — Chat + Minimal Dual API Config
  await page.locator('button[title^="显示/隐藏右侧 AI 助手侧栏"]').click();
  await page.waitForTimeout(220);
  const aiSidebarAlongside =
    (await page.locator('.orca-ai-sidebar').isVisible()) &&
    (await page.locator('.orca-editor-pane').isVisible()) &&
    (await page.locator('.orca-pdf-pane').isVisible());
  const darkAiBg = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.orca-ai-sidebar')).backgroundColor
  );
  const darkChatPersisted = (await page.locator('.orca-ai-sidebar .orca-chat-code-block').count()) >= 1;
  await page.screenshot({ path: path.join(screenshotDir, '15-ai-sidebar-codex-dark.png') });
  // Open minimal API Config view & verify BOTH Google AI Studio & OpenAI API cards (without model preset clutter!)
  await page.locator('button[title="配置 OpenAI / Google AI Studio API"]').click();
  await page.waitForTimeout(200);
  const aiConfigText = await page.locator('.orca-ai-sidebar').innerText();
  const bothApisClean =
    aiConfigText.includes('Google AI Studio') &&
    aiConfigText.includes('OpenAI') &&
    aiConfigText.includes('拉取模型') &&
    !aiConfigText.includes('省钱') &&
    !aiConfigText.includes('服务层级');
  await page.locator('.orca-ai-sidebar').getByRole('button', { name: '测试连接' }).first().click();
  await page.waitForTimeout(200);
  const testOkVisible = await page.locator('.orca-ai-sidebar').getByText(/连接成功/).isVisible();
  await page.screenshot({ path: path.join(screenshotDir, '16-ai-sidebar-config-dark.png') });
  check(
    'Phase 4 Right AI Sidebar (Dark): Codex chat persists across toggle + minimal OpenAI/Gemini config',
    aiSidebarAlongside && darkChatPersisted && bothApisClean && testOkVisible && luminance(parseRgb(darkAiBg)) < 0.2,
    `darkAiBg=${darkAiBg}, persisted=${darkChatPersisted}, bothApisClean=${bothApisClean}, testOk=${testOkVisible}`
  );
  await page.locator('button[title^="收起右侧 AI 侧栏"]').click();
  await page.waitForTimeout(150);

  // 2. arXiv Clean Packager Modal
  await page.keyboard.press('Meta+Shift+e');
  await page.waitForTimeout(250);
  const arxivVisible =
    (await page.getByText('arXiv 源码自动清理与合规打包器').isVisible()) &&
    (await page.getByText('项目通过全部 arXiv 投稿合规体检！').isVisible());
  await page.screenshot({ path: path.join(screenshotDir, '17-arxiv-packager-dark.png') });
  check('Phase 4 arXiv Packager: Analyzes references, .bbl readiness & comment stripping', arxivVisible);
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // 3. Offline Math Formula & Symbol Panel (Cmd+Shift+M)
  await page.keyboard.press('Meta+Shift+m');
  await page.waitForTimeout(220);
  const mathTilesCount = await page.locator('.orca-math-tile .katex').count();
  await page.locator('.orca-math-tile').first().click();
  await page.waitForTimeout(150);
  const mathPreviewVisible = (await page.locator('.modal-box .orca-vis-math-preview .katex-display').count()) >= 1;
  await page.screenshot({ path: path.join(screenshotDir, '18-math-symbol-panel-dark.png') });
  check('Phase 4 Math & Symbol Panel: Renders KaTeX tiles & live formula composer', mathTilesCount >= 8 && mathPreviewVisible);
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // 4. Custom Keybindings & Extensible Plugins Center (Cmd+,)
  await page.keyboard.press('Meta+,');
  await page.waitForTimeout(220);
  const kbVisible = await page.getByText('打开 AI 润色与报错诊断助手').isVisible();
  await page.locator('.modal-box').getByRole('button', { name: /扩展插件/ }).click();
  await page.waitForTimeout(180);
  const pluginsVisible = await page.getByText('顶会论文快捷宏包 (IEEE / NeurIPS / ICLR)').isVisible();
  await page.screenshot({ path: path.join(screenshotDir, '19-keybindings-plugins-dark.png') });
  check('Phase 4 Keybindings & Plugins: Opens customizable shortcuts & macro plugin manager', kbVisible && pluginsVisible);
  await page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(140);

  // Switch back to Explorer for Narrow Viewport test
  await page.locator('.orca-seg-btn', { hasText: '文件' }).click();
  await page.waitForTimeout(120);

  // Responsive Narrow Viewport (960x640 minimum window size) WITH open workspace!
  await page.setViewportSize({ width: 960, height: 640 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, '09-narrow-960x640-dark.png') });
  const narrowCheck = await page.evaluate(() => {
    const header = document.querySelector('.orca-header');
    const rightBtns = document.querySelector('.orca-header-right');
    const paneHeaders = Array.from(document.querySelectorAll('.orca-pane-header'));
    const hRect = header?.getBoundingClientRect();
    const rRect = rightBtns?.getBoundingClientRect();
    return {
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      headerOverflowX: header ? header.scrollWidth - header.clientWidth : 0,
      editorHeaderOverflowX: paneHeaders[0] ? paneHeaders[0].scrollWidth - paneHeaders[0].clientWidth : 0,
      pdfHeaderOverflowX: paneHeaders[1] ? paneHeaders[1].scrollWidth - paneHeaders[1].clientWidth : 0,
      rightClipped: rRect && hRect ? rRect.right > hRect.right + 2 : false,
    };
  });
  check(
    'Responsive 960x640 Orca Workspace: ZERO horizontal clipping on document, header, editor & PDF bars',
    narrowCheck.docOverflowX <= 0 &&
      narrowCheck.headerOverflowX <= 1 &&
      narrowCheck.editorHeaderOverflowX <= 1 &&
      narrowCheck.pdfHeaderOverflowX <= 1 &&
      !narrowCheck.rightClipped,
    JSON.stringify(narrowCheck)
  );

  // Console & Page Errors
  check('Runtime Hygiene: Zero uncaught page errors', pageErrors.length === 0, pageErrors.join('; '));
  check('Runtime Hygiene: Zero console errors', consoleErrors.length === 0, consoleErrors.join('; '));

  console.log(`\n=== Audit Summary (${roundName}): ${passes.length} PASS, ${findings.length} FAIL ===`);
  console.log(`Screenshots saved to: ${screenshotDir}\n`);

  await browser.close();
  process.exitCode = findings.length > 0 ? 1 : 0;
} finally {
  previewProc.kill('SIGTERM');
}
