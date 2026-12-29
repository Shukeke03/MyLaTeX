# 03 — 离线 TeX 引擎打包与 Overleaf 兼容性专题方案

> **核心承诺**：兼容能力不低于 Overleaf，且在**完全断网、不手动装任何第三方 TeX 发行版**的前提下开箱即用。

---

## 1. 为什么 Overleaf 兼容性这么强？

拆解 Overleaf 服务端编译容器（CLSI + TeX Live Docker 镜像）可知，其“几乎任何模板都能直接编过”的秘诀并不神秘，由 5 个核心要素组成：

1. **标准完整的 TeX Live 发行版**（同时提供 `pdfLaTeX`、`XeLaTeX`、`LuaLaTeX`、`LaTeX + dvipdf` 四套引擎与全部标准 CTAN 宏包）。
2. **`latexmk` 自动化多轮编排**：自动决定是否运行 `bibtex` 或 `biber`、是否运行 `makeindex`/`makeglossaries`，以及执行足够轮次直到交叉引用和目录收敛。
3. **预装完善的字体集（含中英文字体）**：尤其是 CJK（思源宋体/黑体、Fandol 字体等）以及标准英文字体，保证 `ctex`/`xeCJK`/`fontspec` 不会因找不到字体崩溃。
4. **辅助外部工具链齐备**：`Perl`（`latexmk` 必需）、`biber`、`epstopdf` / Ghostscript（处理老式 `.eps` 矢量图）、`pygmentize`（支持 `minted` 代码高亮）等。
5. **兼容 `.latexmkrc` 与默认容错参数**：支持模板自带的 `latexmkrc` 钩子，默认使用非阻塞交互模式并允许输出预览 PDF。

**结论**：MyLaTeX 只要在本地完整复现并托管这 5 个要素，就可以在**完全离线**的环境下达到 **与 Overleaf 1:1 持平（甚至针对中文模板更省心）的兼容性**！

---

## 2. 分层离线发行策略（兼顾“包体可控”与“100% 完整兼容”）

完整 TeX Live 解压后约 7~8 GB（压缩后约 4.5 GB）。若强制每个用户首次都下载 5 GB 安装包，安装体验会变重；但若只塞 50 MB 极简引擎，又会出现大量缺包，破坏“离线即开即用”。

因此 MyLaTeX 采用 **三档可平滑升级的离线 TeX 引擎策略**：

| 发行档位 | 下载体积（估算） | 包含内容 | 适用人群与场景 |
| :--- | :---: | :--- | :--- |
| **1. 标准离线版（默认推荐）** | **~0.9 - 1.3 GB**（Zstd 高压缩安装包） | **IDE + 可重定位 TeX Live 学术精选运行时 + 预装 CJK 字体 + 离线包索引库**。内含 `pdflatex/xelatex/lualatex/bibtex/biber/latexmk/makeindex/texcount/gs` 及精选 Top 95%+ 高频学术与中文宏包 | 绝大多数学生与科研人员：下载安装后**无需联网即可编译 95%+ 论文、学位论文、Beamer 与简历** |
| **2. 完整离线扩展包 (`.texpack` / Full Edition)** | **额外 ~3.5 GB**（或一体完整版 ~4.5 GB） | **100% 完整 `scheme-full` TeX Live 离线包**（4000+ 全部 CTAN 宏包与字体） | 物理隔绝内网、实验室统一分发、重度跨学科用户（化学/音乐/古文字/冷门宏包），实现 **Overleaf 100% 1:1 宏包全覆盖** |
| **3. 极速轻量版（无内置引擎）** | **~25 MB (Tauri) / ~150 MB (Electron)** | 仅包含 MyLaTeX IDE + `texlab` + `chktex` + 模板库，启动时自动绑定本机已安装的 MacTeX / TeX Live / MiKTeX | 本机已装好 TeX Live 的老用户，零重复占用磁盘空间 |

### 2.1 标准离线版（Academic Pack）核心预装宏包清单

通过分析 Overleaf 模板画廊、arXiv 源码统计及国内高校学位论文模板依赖，标准离线版强制预装以下集合（基于 `tlmgr` collections + 精选列表自动化构建）：

- **基础与核心引擎**：`collection-basic`, `collection-latex`, `collection-latexrecommended`, `collection-xetex`, `collection-luatex`, `collection-binextra` (`latexmk`, `texcount`, `synctex`)
- **数学与物理**：`collection-mathscience`（`amsmath`, `amssymb`, `mathtools`, `bm`, `siunitx`, `physics`, `braket`, `nicematrix`, `algorithm2e`, `algorithmicx`, `algpseudocode`）
- **绘图、图表与配色**：`collection-pictures`（`pgf`/`tikz`, `pgfplots`, `circuitikz`, `forest`, `subcaption`, `subfig`, `float`, `wrapfig`, `booktabs`, `multirow`, `makecell`, `tabularx`, `longtable`, `threeparttable`, `colortbl`, `xcolor`, `tcolorbox`, `mdframed`, `epstopdf`）
- **参考文献与索引**：`collection-bibtexextra`（`biblatex`, `biber`, `natbib`, `cite`, `gbt7714`, `ieeetran`, `glossaries`, `nomencl`, `imakeidx`）
- **顶会与期刊模板**：`collection-publishers`（`IEEEtran`, `acmart`, `elsarticle`, `llncs`, `revtex`, `apa7`, `aastex`, `aaai` 等常见依赖）
- **幻灯片与排版增强**：`beamer`, `geometry`, `fancyhdr`, `titlesec`, `enumitem`, `hyperref`, `cleveref`, `microtype`, `setspace`, `caption`, `listings`, `minted`（+ 便携 Pygments 运行支持）, `lineno`, `todonotes`, `changes`, `pdfpages`, `appendix`, `subfiles`, `standalone`
- **中文与 CJK 开箱支持（重点优势）**：
  - `collection-langchinese`（`ctex`, `xeCJK`, `zhnumber`, `CJK`, `fandol`）
  - 内置开源高质量中英文字体：**Fandol 宋体/黑体/楷体/仿宋** + **Noto Serif CJK / Noto Sans CJK (子集或完整)** + **Latin Modern / TeX Gyre**，彻底杜绝 Windows/macOS/Linux 不同系统因缺少 SimSun/SimHei/STSong 导致的中文模板报错！

---

## 3. 可重定位（Relocatable）私密 TeX 运行时技术方案

为做到“**不污染用户系统 PATH、免管理员权限、卸载干净、多版本共存**”，内置 TeX Live 必须完全可重定位：

1. **安装位置**：
   - macOS：`~/Library/Application Support/MyLaTeX/runtimes/texlive-2026/`（或嵌入 `.app/Contents/Resources/` + 首次运行解压/硬链接至可写目录以便支持增量装包）
   - Windows：`%LOCALAPPDATA%\MyLaTeX\runtimes\texlive-2026\`（自带便携版 Strawberry Perl 精简运行时供 `latexmk` 调用！）
   - Linux：`~/.local/share/mylatex/runtimes/texlive-2026/`
2. **动态路径注入**：
   - 编译子进程启动前，由 `TexRuntimeManager` 精准注入环境变量：
     - `PATH=<runtime>/bin/<arch>:<tools_dir>:$PATH`
     - `TEXMFROOT=<runtime>`
     - `TEXMFDIST=<runtime>/texmf-dist`
     - `TEXMFLOCAL=<runtime>/texmf-local`
     - `TEXMFVAR=<runtime>/texmf-var`
     - `TEXMFCONFIG=<runtime>/texmf-config`
     - `OSFONTDIR=<runtime>/fonts/opentype:<system_fonts>`（让 `XeLaTeX`/`LuaLaTeX` 自动扫描内置 CJK 字体！）
     - `max_print_line=10000`、`error_line=254`、`half_error_line=238`
3. **跨平台 `latexmk` 与 Perl 依赖处理**：
   - macOS / Linux 系统自带 Perl（仍需校验核心模块完整性，缺失则随包补齐小模块）。
   - **Windows 关键细节**：Windows 默认没有 Perl！而 `latexmk` 和 `texcount` 都是 Perl 脚本。必须在 Windows 包内**内置便携精简版 Perl（约 15~25 MB）**，保证 Windows 用户 100% 真正开箱即用！
4. **离线缺失宏包智能解析（Offline Package Resolver）**：
   - 软件内置从 TeX Live `texlive.tlpdb` 预先编译生成的轻量索引表 `tlpdb-index.sqlite`（仅 ~3 MB），记录全部 **文件名（如 `tikzlibraryarrows.meta.code.tex`、`acmart.cls`） → 所属 CTAN 宏包名** 的精确映射。
   - 当用户编译遇到 `! LaTeX Error: File 'xxx.sty' not found.` 时：
     1. 立即离线查表定位到确切的宏包名（例如 `xxx.sty` 属于 `foo-bundle`）。
     2. 若用户已挂载 **Full 离线扩展包 (`.texpack`)**：一键（或自动）从本地离线包解压注入 `texmf-dist` 并执行 `mktexlsr`，5 秒内自动重试编译！
     3. 若用户当前连网且开启“允许在线按需补包”：一键后台调用私密 `tlmgr install foo-bundle` 补装（自动走国内镜像如清华/中科大源加速，或自动测速选最快镜像）。
     4. 若处于纯离线且未装 Full 包：明确告诉用户缺失的具体包名与离线导入指引。

---

## 4. Overleaf 特殊兼容细节与“坑点”攻克清单

真正做到“兼容不输 Overleaf”，必须提前解决以下实际迁移中最常见的 8 大坑点：

| # | Overleaf 常见场景 / 坑点 | 传统本地软件为什么会挂 | MyLaTeX 兼容解决方案 |
| :---: | :--- | :--- | :--- |
| 1 | **中文模板默认用 pdfLaTeX 编译报错** | 用户直接点编译，不了解要切 XeLaTeX | 自动扫描主文件及导言区：检测到 `ctex`/`xeCJK`/`fontspec` 或大量 UTF-8 中文且未用 `CJKutf8` 时，**自动切换或横幅一键推荐切换为 `XeLaTeX`** |
| 2 | **Linux 区分大小写 vs macOS/Windows 不区分** | Overleaf 在 Linux 运行，本地写 `\includegraphics{Fig1.png}` 实际文件是 `fig1.png`，本地能过传回 Overleaf 报错 | **跨平台文件名大小写静态检查器**：在诊断面板给出“Overleaf 兼容性警告：文件名大小写不一致，上传 Overleaf 可能编译失败”并支持一键修正 |
| 3 | **子目录 `\include{chapters/ch1}` 与 `-outdir` 冲突** | 指定 `-outdir` 时 TeX 不会自动建子目录，报 `can't write on file chapters/ch1.aux` | 编译前扫描项目所有子目录结构并在隔离 `build/` 目录预建空目录树 |
| 4 | **项目自带 `latexmkrc` / `.latexmkrc`** | 很多本地编辑器忽略项目里的 `latexmkrc` | 完整遵循 Overleaf 规则：优先读取项目根目录的 `latexmkrc` 或 `.latexmkrc`，并与软件自身配置安全合并（且对危险自定义 Perl 指令做安全校验） |
| 5 | **`BibTeX` vs `Biber` 混用报错** | 手动配置错误导致参考文献全显示 `[?]` | `latexmk` 自动检测 `.bcf`（`biblatex`）调用 `biber`，检测 `.aux` 中的 `\bibdata` 调用 `bibtex`；诊断面板专门识别 `biblatex/biber` 版本或编码问题 |
| 6 | **`minted` 代码高亮报错** | 需要 `--shell-escape` + Python `pygmentize` + `outputdir` 对齐 | 内置/检测便携高亮支持，提供项目级 `--shell-escape` 安全确认弹窗，自动向 `minted` 注入 `outputdir` 参数 |
| 7 | **`.eps` 矢量图与旧宏包** | 缺 Ghostscript / `epstopdf` | 标准离线包内置轻量化 Ghostscript（或 `epstopdf` 支持），保证 IEEE/物理期刊老图无缝编译 |
| 8 | **Overleaf `.zip` 主文件识别** | 导入多 `.tex` 项目后不知道哪个是入口文件 | 智能主文件嗅探器：优先匹配含 `\documentclass` 且不在子目录的 `main.tex` / 唯一含 `\documentclass` 的文件，并在项目栏清晰标记可随时切换 |

---

## 5. Overleaf 兼容性自动化认证测试套件（Compatibility Benchmark Suite）

我们不能凭感觉说“兼容性差不多”，必须建立一套**可自动化运行的 CI 回归测试集**（位于 `tests/overleaf-compat-suite/`），要求在 **断网容器/沙箱环境** 中使用 MyLaTeX 标准离线版全部编译通过、零 Fatal Error、PDF 页数与文本抽取校验通过：

### 覆盖的 25+ 基准模板清单
1. **国际顶会 / 期刊（英文）**：
   - `IEEEtran`（双栏会议 + 期刊模式 + `.eps` 图 + `IEEEtran.bst`）
   - `acmart`（ACM SIGCONF 双栏 + `ACM-Reference-Format`）
   - `NeurIPS` / `ICML` / `CVPR` / `ICLR` 近年官方模板
   - `Springer LNCS` (`llncs.cls`)
   - `Elsevier` (`elsarticle.cls`)
   - `APS REVTeX 4.2`（物理期刊双栏公式密集）
2. **中文与多语言文档（核心优势检验）**：
   - `ctexart` / `ctexbook`（默认 Fandol 字体 + 思源字体，XeLaTeX & LuaLaTeX 双测）
   - 清华大学学位论文模板 (`ThuThesis`) 或典型高校 `GB/T 7714` 参考文献 (`gbt7714` / `biblatex-gb7714-2015`)
   - 中英混排科技报告 + 中文书签 (`hyperref`) + 表格/代码高亮
3. **复杂结构与重型宏包**：
   - 多文件大型文档（`\include{chapters/ch1}`, `\input`, `\subfile`, `\graphicspath{{figures/}}`）
   - `biblatex` + `biber`（多 `.bib` 文件 + `natbib` 兼容模式）
   - `TikZ` + `PGFPlots` 复杂矢量绘图 + `standalone` 子图
   - `Beamer`（`metropolis` / `Madrid` 主题 + 中文 Beamer）
   - `glossaries` + `makeindex`（术语表与索引自动多轮构建）
   - `tcolorbox` + `listings` + `minted`（开启受控 shell-escape 测试）
   - `chemfig` / `mhchem`（化学结构式与反应式）
   - `moderncv` / `AltaCV`（学术简历）
   - 带自定义 `.latexmkrc` 钩子的 Overleaf 导出 `.zip` 真实项目

**准出标准**：
- 标准离线版：**≥ 24/25（96%+）在完全断网下一次编译通过**（若个别模板如极冷门字体/特殊宏包未含在标准包，必须能被缺包解析器准确识别包名）。
- 完整离线版（Full Pack）：**25/25（100%）在完全断网下一次编译通过**。
