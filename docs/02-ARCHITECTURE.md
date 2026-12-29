# 02 — 系统架构与技术选型文档

> **文档状态**：已确认 v1.1（技术选型已锁定：Tauri 2 + React/TS + macOS ARM64 优先 + 标准离线版默认）

---

## 1. 架构设计原则

1. **离线自治（Offline-First）**：所有核心服务（TeX 编译、LSP 语义分析、PDF 渲染、SyncTeX、模板、字数统计、历史记录、拼写检查）均以本地原生进程或本地资源库形式运行，零外部网络强依赖。
2. **原生级编译与零妥协兼容性**：不造“半成品 LaTeX 编译器”，直接封装并托管标准 TeX Live 工具链与 `latexmk`，保证与 Overleaf 底层行为一致。
3. **进程隔离与响应不卡顿**：耗时操作（TeX 编译、`texlab` 分析、大 PDF 渲染、Git/索引扫描）全部运行在独立子进程或 Worker 线程中，UI 线程保持 60fps+ 丝滑响应。
4. **源码即唯一真相（Source-of-Truth）**：无论是 Visual 视图、表格编辑器还是大纲导航，均直接围绕纯文本 `.tex` 源码操作，不引入私有专有文件格式。

---

## 2. 总体系统架构图

```mermaid
flowchart TB
    subgraph UI["前端渲染层 (React + TypeScript + Vite)"]
        direction LR
        Workbench["三栏工作台 Shell\n(文件树 / 大纲 / 面板管理)"]
        Editor["编辑器核心 (CodeMirror 6)\n- Lezer LaTeX 语法\n- 无损 Visual (WYSIWYM) 装饰层\n- Inline Math (KaTeX) 预览\n- Visual Table / Symbol 工具"]
        PdfView["PDF 预览器 (PDF.js)\n- WebWorker 后台光栅化\n- 双缓冲零闪烁切换\n- SyncTeX 高亮叠层"]
        DiagUI["诊断与工具视图\n- 错误/警告卡片 & Log 视图\n- 历史时间轴 & Diff\n- 文献 (.bib) 工作室"]
    end

    subgraph Core["桌面宿主与核心服务层 (Rust / Tauri 2 推荐，或 Electron Main)"]
        IPC["类型安全 IPC / 事件总线"]
        ProjMgr["项目与文件系统服务\n(Watcher / 原子写入 / Overleaf Zip 互导)"]
        BuildOrch["编译编排引擎\n(latexmk 调度 / 隔离 OutDir / 进程取消)"]
        LogParser["日志与诊断解析器\n(TeX/BibTeX/Biber/ChkTeX 结构化提取)"]
        SyncTexSvc["SyncTeX 双向定位引擎\n(原生 synctex_parser 解析 .synctex.gz)"]
        LspBridge["LSP 网关与知识库\n(texlab 管理 + CWL 宏包补全索引)"]
        TexMgr["TeX 运行时管理器\n(内置/完整离线包/系统 TeX 发现 & 缺包查询)"]
        HistGit["本地历史快照 & Git 服务\n(自动 Checkpoint / Diff / Zotero 本地同步)"]
    end

    subgraph LocalBin["内置离线运行时与本地存储"]
        TexLive["托管 TeX Live 运行时\n(pdflatex/xelatex/lualatex/biber/latexmk/texcount + CJK 字体)"]
        Tools["轻量原生辅助工具\n(texlab / chktex / tex-fmt)"]
        Storage["本地磁盘\n- 用户项目目录 (*.tex, *.bib, figures/)\n- .mylatex/ (缓存、快照、批注)\n- AppData/ (TeX 运行时、离线包索引、模板库)"]
    end

    UI <--> IPC
    IPC --> ProjMgr
    IPC --> BuildOrch
    IPC --> SyncTexSvc
    IPC --> LspBridge
    IPC --> TexMgr
    IPC --> HistGit

    BuildOrch --> TexLive
    BuildOrch --> LogParser
    LspBridge --> Tools
    ProjMgr --> Storage
    TexMgr --> TexLive
    HistGit --> Storage
```

---

## 3. 核心架构决策记录 (ADRs)

### ADR-001：桌面端技术栈选型（Tauri 2 vs Electron）

| 维度 | 方案 A：**Tauri 2 (Rust + React/TS)** 【主推荐】 | 方案 B：**Electron (Node.js + React/TS)** 【备选】 |
| :--- | :--- | :--- |
| **启动速度与内存** | 冷启动 < 0.8s，空闲内存 ~90-150MB，极契合“即开即用” | 冷启动 ~1.5-2.5s，空闲内存 ~250-450MB |
| **壳体积开销** | ~15MB（可将安装包体积预算全部留给离线 TeX 运行时） | ~140-180MB（含内置 Chromium + Node） |
| **后端原生能力** | Rust 直接调用 `synctex_parser`、`git2`、`notify`、`tokio` 子进程调度，高性能低开销 | Node.js 生态成熟，文件/进程/SQLite（`better-sqlite3`）开发极快 |
| **渲染一致性** | 依赖系统 WebView（macOS WKWebView / Win WebView2 / Linux WebKitGTK），需注意跨平台 CSS/PDF.js 细节测试 | 三端 100% 一致 Chromium 内核，前端表现零差异 |
| **开发门槛与本机环境** | 需安装 Rust 工具链（`rustup`），双语言（Rust + TS）开发 | 单语言全栈 TypeScript，本机已有 Node.js，MVP 迭代速度最快 |

> **决策建议**：
> - 若追求极致桌面体验（秒开、低内存、小壳体积、长期产品级打磨）→ **选方案 A：Tauri 2 + React + TypeScript**。
> - 若希望单语言快速推出跨平台 MVP 并避免 Linux/Windows WebView 兼容差异 → **选方案 B：Electron + React + TypeScript**。
> - **解耦设计**：前端（React + CodeMirror 6 + PDF.js）与核心业务协议通过清晰的 IPC 接口完全解耦；且外部重计算工具（`latexmk`、`texlab`、`chktex`）均以子进程运行，两种壳均可平滑复用 80%+ 架构设计。

---

### ADR-002：TeX 编译引擎路线（为什么不选纯 Tectonic / WASM）

- **排除纯 WASM（SwiftLaTeX / BusyTeX）**：缺乏完整 `biber`/`makeglossaries`/`minted` 支持、大论文编译慢且易 OOM、宏包生态滞后，无法达到 Overleaf 兼容性。
- **排除纯 Tectonic**：仅基于 XeTeX，不兼容依赖 `pdfLaTeX`（如特定 `microtype`/期刊投稿要求）或 `LuaLaTeX` 的模板，且离线上线机制与完整 TeX Live 有偏差。
- **采用方案**：**内置可重定位标准 TeX Live 运行时 + `latexmk` 编排器**（详见 [03-TEX-COMPATIBILITY.md](03-TEX-COMPATIBILITY.md)）。
  - 彻底对齐 Overleaf 的底层编译流水线（Overleaf CLSI 本质即 `texlive` + `latexmk`）。
  - 通过“标准离线学术包 (~1GB) + 可选 Full 离线包 (~4.5GB) + 本机 TeX 复用”三档策略兼顾开箱体积与 100% 兼容性。

---

### ADR-003：编辑器与无损可视化模式架构

- **选型**：**CodeMirror 6**（Overleaf 官方亦已全面升级至 CodeMirror 6！）
  - 相比 Monaco Editor：CM6 体积更轻、移动端/高分屏滚动性能优异、对**行内自定义高度 Widget（公式块、图片卡片、变高标题）**的原生装饰器（`ViewPlugin` / `StateField` / `Decoration.replace`）支持远胜 Monaco，非常适合实现 **WYSIWYM 无损可视化模式**。
- **语法解析**：定制 Lezer 增量 LaTeX 语法解析器（支持实时局部重解析，十万行文件不卡顿），精确区分：
  - 导言区 vs 正文区
  - 数学模式（`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, `equation/align/gather/...`）
  - 原样环境（`verbatim`, `lstlisting`, `minted`, `\verb|...|`）
  - 注释区（跳过拼写与命令误判）
- **Visual Mode 实现原理**：
  - 共享同一个 CodeMirror `EditorState` 文档字符串（零 AST 序列化失真）。
  - 在 Visual 模式下启用一组 CM6 装饰扩展：当光标**不在**某行内公式/加粗标记/图片/引用范围内时，用渲染后的 KaTeX 公式、富文本样式、图片缩略图或引用芯片 `Decoration.replace` 显示；当光标移入或点击时自动展开源码并保留即时预览浮动条。
  - **优势**：切换 `Code ↔ Visual` 耗时 < 10ms，Undo/Redo 栈完全统一，对任何自定义宏/TikZ/复杂模板 100% 零破坏！

---

### ADR-004：LaTeX 语言智能与日志诊断架构

1. **静态语义层 — 内置 `texlab` (LSP)**：
   - 打包单文件原生二进制 `texlab`（MIT/GPL 兼容开源，约 10MB）。
   - 提供工业级多文件依赖图分析、Go-to-Definition、Find References、Symbol Rename、BibTeX 语义补全、文档大纲符号树。
2. **宏包知识库层 — 离线 CWL / JSON 补全索引**：
   - 内置预编译 SQLite / JSON 宏包命令库（覆盖 500+ 常用宏包命令、环境与参数签名），解析当前文档导言区的 `\usepackage` 及自定义 `\newcommand`，实现毫秒级离线智能补全与悬停文档提示。
3. **代码质量层 — `ChkTeX` + 离线拼写检查**：
   - 后台异步运行 `chktex` 提供 LaTeX 排版最佳实践警告（如 `...` 建议改为 `\ldots`、引号配对、不间断空格 `~` 提示）。
   - 集成离线 Hunspell 词典（配合 LaTeX AST 过滤器，仅检查正文自然语言文本，忽略宏命令与数学公式）。
4. **精准日志解析器（关键工程技巧）**：
   - TeX 日志臭名昭著的痛点是 **默认 79 字符强制折行**，会导致正则解析器把文件路径和错误信息截断。
   - **解决方案**：编译时通过环境变量与托管 `texmf.cnf` 强制注入：
     - `max_print_line=10000`
     - `error_line=254`
     - `half_error_line=238`
     - `-file-line-error` 参数
   - 配合针对 `TeX / BibTeX / Biber / LaTeX Font / Package / Overfull hbox` 的状态机解析器，将错误与警告 100% 准确映射到具体子文件与行号，并结合内置规则库给出中文/英文可读修复建议。

---

### ADR-005：零闪烁 PDF 预览与原生 SyncTeX

- **渲染引擎**：**PDF.js**（Worker 线程解码与渲染 + Canvas HiDPI 适配 + TextLayer 支持划词复制与搜索 + AnnotationLayer 支持内部交叉引用/目录超链接点击跳转）。
- **零闪烁热更新协议**：
  1. 编译成功后，后端计算新 PDF 校验并通知前端（通过自定义本地协议流式读取，避免大 Base64 内存拷贝）。
  2. 前端在后台加载新 `PDFDocumentProxy`，仅针对当前视口可见页及前后各 2 页离屏渲染到缓冲 Canvas。
  3. 缓冲 Canvas 渲染完毕后，在单个 `requestAnimationFrame` 内原子交换显示，并精准维持原页面的相对滚动百分比与缩放倍率。
- **SyncTeX 双向定位**：
  - 直接通过原生库（或嵌入式 `synctex` CLI / C FFI 绑定 `synctex_parser.c`）查询构建目录中的 `.synctex.gz`，并做好**构建目录路径 ↔ 源码目录路径**的规范化映射（支持 macOS/Windows 路径差异与中文/空格文件名）。
  - 支持单行到多矩形区域的精确高亮动画。

---

### ADR-006：干净构建目录与安全沙箱

- **问题**：直接原地编译会在项目目录产生大量 `.aux`, `.log`, `.fls`, `.fdb_latexmk`, `.synctex.gz`, `.bbl`, `.blg`, `.out`, `.toc`, `.nav`, `.snm` 等垃圾文件；但简单传 `-outdir` 又会导致部分老旧宏包（如早期 `minted`、`epstopdf`、嵌套子目录 `\include{chapters/ch1}`）失败！
- **工程解法**：
  - 采用 **“受控镜像构建目录 + 智能兼容策略”**：
    1. 默认使用项目外部/隐藏缓存目录 `<project>/.mylatex/build/<main_hash>/` 作为 `-outdir`（对于嵌套 `\include{dir/file}`，编译前自动在 `outdir` 预先创建对应的空子目录骨架，彻底解决经典的 `I can't write on file 'chapters/ch1.aux'` 报错！）。
    2. 为 `minted` 自动传入 `-output-directory` 同步环境变量或自动注入 `\PassOptionsToPackage{outputdir=...}{minted}` 兼容钩子。
    3. 设置环境变量 `TEXINPUTS`、`BIBINPUTS`、`BSTINPUTS` 指向项目源码根目录，确保所有相对路径资源 100% 可寻址。
    4. 对于极少数强依赖原地写入的特殊宏包，提供项目级“原地编译（带自动清理辅助文件）”兜底开关。
- **安全模型（`--shell-escape` 管控）**：
  - 默认严格关闭 `--shell-escape`（禁用任意外部命令执行，防止打开陌生 `.tex` 模板触发恶意代码）。
  - 检测到 `minted` / `svg` / `gnuplot` 需要外部执行器时，弹出明确的项目级风险确认框，仅在用户显式信任该项目后开启，并记录在本地信任白名单中。

---

### ADR-007：本地历史快照与 Git 架构

- **设计目标**：像 Overleaf History 一样“无感自动保存每一步修改、随时对比和回滚”，同时**不污染用户的真实 Git 提交历史**！
- **实现方案**：
  - **双轨存储**：
    1. **自动本地历史（Shadow History）**：在 `<project>/.mylatex/history.git`（独立 bare/shadow 仓库）或基于内容寻址的 SQLite/Zstd 快照库中，于每次编译成功或每 5 分钟有改动时自动记录增量快照（仅追踪文本源码与小文件，自动过滤大型构建产物）。支持打里程碑标签（Label）、任意两版本逐行/逐词 Diff、一键恢复单文件或整个项目。
    2. **用户标准 Git 集成**：直接读写项目根目录的 `.git`，提供分支切换、暂存、提交、可视化 Diff、与远程 GitHub/GitLab/Overleaf Git Bridge 同步。

---

## 4. 核心业务数据流

### 4.1 一次编译的完整生命周期

```mermaid
sequenceDiagram
    participant U as 用户 / 编辑器
    participant F as 前端工作台
    participant B as 编译编排引擎 (Backend)
    participant T as TeX Live / latexmk
    participant P as 日志解析 & SyncTeX

    U->>F: 按 Cmd+S / 触发自动编译
    F->>B: saveAndCompile(projectId, mainFile, profile)
    B->>B: 原子写盘 + 准备 outdir 子目录骨架
    B->>B: 若有前次未完成编译，优雅终止旧进程树
    B->>T: 启动 latexmk (注入 max_print_line=10000 等参数)
    loop 实时进度流
        T-->>B: stdout/stderr 阶段进度 (Pass 1 / Biber / Pass 2)
        B-->>F: emit(compile:progress)
    end
    T-->>B: 退出码 + 生成 PDF & .log & .synctex.gz
    B->>P: 解析 .log + 索引 .synctex.gz + 检测缺失宏包
    P-->>B: 结构化 Diagnostics + 缺失宏包建议 + PDF 句柄
    B-->>F: emit(compile:finished, {pdfUrl, diagnostics, elapsedMs})
    F->>F: PDF.js 双缓冲无闪烁刷新 + 更新错误徽章
    opt 编译成功且距上次快照 >= 阈值
        B->>B: 后台异步写入本地历史快照
    end
```

---

## 5. 规划代码仓库目录结构

以推荐的 **Tauri 2 + React/TypeScript** 架构为例（若最终选择 Electron，则 `src-tauri/` 对应替换为 `electron/`，其余结构完全一致）：

```text
MyLaTeX/
├── README.md
├── docs/                          # 项目文档（PRD / 架构 / 兼容性 / 路线图）
│   ├── 01-PRD.md
│   ├── 02-ARCHITECTURE.md
│   ├── 03-TEX-COMPATIBILITY.md
│   └── 04-ROADMAP-PLAN.md
├── package.json
├── pnpm-workspace.yaml            # 多包管理（前端、共享协议、编辑器扩展）
├── apps/
│   └── desktop/                   # 桌面主应用
│       ├── src/                   # React + TypeScript 前端
│       │   ├── app/               # 布局、路由、全局状态 (Zustand)
│       │   ├── features/
│       │   │   ├── workspace/     # 文件树、标签页、大纲、全局搜索
│       │   │   ├── editor/        # CodeMirror 6、Lezer 语法、Visual 模式、补全 UI
│       │   │   ├── pdf-viewer/    # PDF.js 双缓冲渲染、SyncTeX 高亮、独立窗口
│       │   │   ├── compiler/      # 编译配置、进度条、错误/警告诊断与 Log 视图
│       │   │   ├── bibliography/  # .bib 编辑器、Zotero 本地同步
│       │   │   ├── history/       # 本地快照时间轴、Diff 对比、Git 面板
│       │   │   ├── helpers/       # 表格编辑器、符号面板、剪贴板插图、字数统计
│       │   │   └── templates/     # 离线模板画廊、Overleaf/arXiv 导入导出
│       │   └── lib/ipc/           # 类型安全后端调用封装
│       └── src-tauri/             # Rust 核心后端 (或 electron/main/)
│           └── src/
│               ├── commands/      # IPC 接口层
│               ├── compiler/      # latexmk 编排、进程管理、outdir 镜像、日志解析
│               ├── tex_runtime/   # 内置/系统 TeX 发现、离线包管理、缺包映射
│               ├── synctex/       # SyncTeX 双向定位引擎
│               ├── lsp/           # texlab 进程管理与 JSON-RPC 桥接
│               ├── project/       # 文件监听、原子写入、Overleaf Zip / arXiv 打包
│               ├── history/       # 自动本地快照引擎 & Git 封装
│               └── zotero/        # 本地 Zotero / Better BibTeX 读取器
├── packages/
│   ├── latex-grammar/             # 独立 Lezer LaTeX / BibTeX 语法解析包
│   ├── latex-log-parser/          # 结构化 TeX 日志与错误诊断库（含完善单测）
│   └── cwl-data/                  # 离线宏包命令补全数据库构建脚本
├── resources/
│   ├── templates/                 # 内置离线学术/中文/幻灯片模板库
│   └── dictionaries/              # 离线拼写词典与学术词表
├── scripts/
│   └── tex-bundler/               # 离线 TeX Live 标准包 / 完整包自动化构建与裁剪脚本
└── tests/
    └── overleaf-compat-suite/     # 25+ 权威学术模板自动化兼容性回归测试套件
```
