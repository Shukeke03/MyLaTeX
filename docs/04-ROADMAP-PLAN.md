# 04 — 分阶段研发计划、里程碑与风险控制 (Implementation Plan)

> **实施策略**：垂直切片、尽早可用。先打通“写 → 编 → 看 → 双向跳”的闭环 MVP，再注入内置离线 TeX 运行时与 LSP 智能，随后补齐无损可视化模式与超越 Overleaf 免费版的生产力功能，最后完成全模板兼容性认证与跨平台打包发布。

---

## 1. 里程碑全景路线图

```mermaid
flowchart LR
    P0["Phase 0\n架构确认与脚手架\n(1 周)"] --> P1["Phase 1: MVP\n写/编/看/SyncTeX 闭环\n(3-4 周)"]
    P1 --> P2["Phase 2: Overleaf 核心对标\n内置离线 TeX + LSP + 模板\n(4-5 周)"]
    P2 --> P3["Phase 3: 体验跃升\nVisual 模式 + 历史/Git + 文献\n(4-5 周)"]
    P3 --> P4["Phase 4: 认证与发布\n25+ 模板压测 + 全平台离线包\n(2-3 周)"]
    P4 --> P5["Phase 5: 生态进阶 (可选)\n批注修订 / 局域网协作 / 可选 AI"]
```

*(注：以上周期按全职研发节奏估算；若采用 AI 辅助高速迭代，Phase 0~2 的核心可运行版本可显著压缩，具体以每个阶段的验收标准 DoD 为准。)*

---

## 2. 分阶段详细任务拆解

### Phase 0：架构确认与工程脚手架（基础底座） ✅ 已完成
**目标**：锁定技术选型，搭好 Monorepo 工程结构、CI 检查与最简可运行窗口。
- [x] **技术选型拍板**：确认桌面壳（Tauri 2）、首批目标平台（macOS ARM64 优先）、默认 TeX 打包档位（标准离线版）。
- [x] **工程初始化**：建立 `pnpm` Monorepo（`apps/desktop` + Tauri 2 Rust 后端 + React/Vite/TS 前端）。
- [x] **基础工程规范**：TypeScript 严格模式、前后端 IPC 类型契约定义、Rust 端到端单元测试。
- [x] **可运行空壳验证**：启动桌面窗口，打通前后端 IPC（自动探测 `/Library/TeX/texbin`）。

**Phase 0 验收标准 (DoD)**：一键命令可启动开发模式桌面窗口，前后端双向事件通信与单元测试跑通。

---

### Phase 1 (MVP)：核心写作闭环 — “能写、能编、能看、能双向跳” ✅ 已完成
**目标**：打造一个已经比基础本地工具好用的三栏 LaTeX 编辑器，完整跑通 Overleaf 最核心的写作-编译-预览循环。
- [x] **三栏可调工作台 UI**：
  - 左侧：项目文件树（新建/重命名/删除、图片预览、设置主 `.tex` 文件）+ 跨文件文档大纲 (Outline)。
  - 中间：多标签页 CodeMirror 6 编辑器 + LaTeX 语法高亮 + 自动括号/环境闭合 + 智能补全（`\cite`/`\ref`/`\includegraphics`/`\begin`）+ 悬停 KaTeX 公式预览 + 快捷键（`Cmd+S` 编译 / `Cmd+Enter` 正向定位）。
  - 右侧：基于 PDF.js 的预览器（平滑缩放、适应宽度、页码导航、**双缓冲零闪烁热更新**、内置离线 CMap/字体）。
- [x] **核心编译引擎 (`CompilerService`)**：
  - 封装 `latexmk`，支持 `pdfLaTeX` / `XeLaTeX` / `LuaLaTeX` / `LaTeX (dvipdf)`，并提前内置智能引擎检测（中文 `ctex` 自动切换 `XeLaTeX`）。
  - 实现隔离构建目录（自动预建子目录骨架，保持源码目录整洁）+ 注入 `max_print_line=10000` + 编译中止（取消旧任务）。
  - 支持草稿模式开关、遇错即停开关、防抖自动编译开关、`shell-escape` 开关。
- [x] **结构化日志解析与错误诊断 (`log_parser.rs`)**：
  - 解析 TeX / BibTeX / Biber 错误与警告，生成 Overleaf 风格的红/黄卡片（含中文排错提示）并支持点击跳转至对应文件与行号 + 原始 Log 搜索视图。
- [x] **精准双向 SyncTeX**：
  - 代码 → PDF 正向跳转（脉冲高亮框）；PDF 双击 / `⌘+点击` → 代码反向跳转（支持多文件 `\input`/`\include`）。
- [x] **Overleaf `.zip` 互导 & 字数统计**：
  - 一键导入 Overleaf 导出的 `.zip` 并自动识别主 `.tex`；一键导出纯净 Overleaf `.zip` 与编译产物 PDF；内置 `texcount` 字数统计。

**Phase 1 验收标准 (DoD)**：导入一个真实的 IEEE 或中文 Overleaf `.zip` 项目，修改正文并保存，2 秒内实现零闪烁 PDF 更新，报错卡片精准定位行号，正反向 SyncTeX 准确无误。

---

### Phase 2 (Overleaf 核心对标)：“离线即开即用 + 智能编辑 + 模板库” ✅ 已完成
**目标**：彻底消灭环境配置门槛，达到“不装任何 TeX、断网安装打开就能写论文”的产品核心要求。
- [x] **离线 TeX 运行时打包器 (`scripts/tex-bundler`)**：
  - 自动化脚本 (`build-offline-runtime.sh` + `package-profiles.json`) 构建**可重定位标准离线 TeX Live（Academic Pack ~1GB）**与 Full 扩展包，内置 CJK 字体与 `texlab` sidecar。
  - 实现 `TexRuntimeManager` + UI 管理中心：一键切换本机/托管离线运行时、支持导入离线 `.texpack.tar.gz` 扩展包。
  - 内置压缩离线 `tlpdb-index.tsv.gz`（**23,940 个 TeX 文件 / 4,778 宏包，仅 246 KB**），遇到缺 `.sty`/`.cls`/`.bst` 离线精准定位宏包名并支持 Problems 面板一键 `tlmgr` 安装。
  - 实现**智能引擎识别**（检测到 `ctex`/`xeCJK`/`fontspec` 自动切换 `XeLaTeX`）与 **Overleaf 文件名大小写兼容静态检测**。
- [x] **深度 LaTeX 语言智能**：
  - 集成真实 **`texlab` LSP** 客户端（`lsp.rs`），实现跨文件 Go-to-Definition (`F12`/`⌘点击`)、Find References (`⇧F12` + 底部 `REFERENCES` 面板)、跨文件符号重命名 (`F2`) 与 LSP 文档 Hover。
  - 集成离线包感知 CWL 补全库（`cwlPackages.ts`）：动态解析 `\usepackage` 与自定义 `\newcommand`，联动 `\cite{}`/`\ref{}`/`\includegraphics{}` 补全。
  - 悬停行内公式即时预览（离线 KaTeX）。
- [x] **开箱即用生产力工具**：
  - 内置 **8 套离线学术模板画廊**（中文论文 `ctexart`、中文多文件学位论文 `ctexbook`、英文论文、IEEE 双栏 `IEEEtran`、NeurIPS 风格 AI 论文、Beamer 答辩幻灯片、现代学术简历 CV、实验报告 `listings`，8/8 经真机编译验证通过）。
  - 剪贴板 `⌘V` 直接贴图 & 拖拽图片入库弹窗（自动存盘 `figures/` 并插入规范 `figure` 环境）。
  - 内置 `texcount` 离线中英文字数统计。
  - **双屏独立 PDF 预览窗口**（Tauri 多窗口 + 跨窗口实时编译同步与双向 SyncTeX）。
  - 完整 VS Code Dark+ / Light Modern 双主题与 macOS 原生标题栏联动、编辑器字号缩放 (`⌘+`/`⌘-`/`⌘0`)。

**Phase 2 验收标准 (DoD)**：在一台**完全未安装任何 TeX 软件且处于飞行模式（完全断网）**的干净电脑上安装 MyLaTeX，30 秒内通过内置模板分别新建并成功编译 1 篇英文 IEEE 论文和 1 篇中文 `ctex` 论文，所有补全/大纲/SyncTeX/字数统计 100% 离线工作。

---

### Phase 3 (体验跃升 & 超越免费版 Overleaf)：“Visual 模式 + 历史/Git + 文献 + 表格”
**目标**：补齐 Overleaf 视觉编辑器和付费功能，形成强产品差异化竞争力。
- [ ] **无损混合可视化编辑模式 (`Code ↔ Visual`)**：
  - 基于 CodeMirror 6 装饰器实现 WYSIWYM：标题层级排版、粗斜体、行内/行间 KaTeX 公式原地渲染、图片缩略图、引用/交叉引用胶囊，点击原地展开源码编辑，100% 往返无损。
  - 顶部富文本辅助工具栏（与源码精准同步）。
- [ ] **可视化表格编辑器 & 符号面板**：
  - 类 Excel 表格编辑弹窗：支持从 Excel/CSV/Markdown 粘贴转 `booktabs` 三线表、合并单元格、已有 LaTeX 表格反解析回填。
  - 离线数学符号分类面板与关键词模糊搜索。
- [ ] **离线版本历史 & Git 集成**：
  - 后台无感自动本地历史快照（不污染 `.git`），提供 Overleaf 风格时间轴、里程碑 Label、逐行/逐词 Diff 对比与一键回滚。
  - 内置标准 Git 客户端面板（暂存、提交、分支、冲突提示、连网时推送/拉取 GitHub/GitLab/Overleaf Git）。
- [ ] **参考文献工作室 & 本地 Zotero 离线同步**：
  - `.bib` 表格视图 + 源码双视口、重复条目检测、字段格式化、拖拽 PDF 本地提取元数据/DOI。
  - 支持离线直连本地 Zotero SQLite / Better BibTeX 导出监听，断网也能实时同步文献库！
- [ ] **写作质量与投稿工具**：
  - 集成 `ChkTeX` 静态检查与离线 Hunspell 英文/学术拼写检查（跳过 LaTeX 命令）。
  - 一键 **arXiv 投稿打包器**（清理注释、扁平化检查、自动打包 `.bbl` 与引用图片、校验上传大小限制）。

**Phase 3 验收标准 (DoD)**：可在 Visual 与 Code 模式间无损切换编辑复杂论文；断网环境下完成 Zotero 文献引用、Excel 表格粘贴转换、查看 10 分钟前版本 Diff 并单文件回滚。

---

### Phase 4：兼容性认证、性能打磨与跨平台发布
**目标**：达到可公开分发的稳定 Release 质量。
- [ ] **25+ 权威模板离线兼容性回归测试**：
  - 搭建自动化断网测试流，对 [03-TEX-COMPATIBILITY.md](03-TEX-COMPATIBILITY.md) 中的 25+ 基准模板逐一回归，修复全部边界 Bug（`minted`、子目录 `\include`、`biber`、`.latexmkrc`、`epstopdf`、特殊 CJK 字体回退）。
- [ ] **大文档极限压测与优化**：
  - 300 页、50+ 子文件、100+ 图表的学位论文压测：优化编辑器滚动帧率、PDF.js 内存回收（Canvas LRU 缓存）、文件监听防抖、冷启动时间（目标 < 1.5s）。
- [ ] **多平台离线安装包与 Full 扩展包构建流水线**：
  - macOS Universal/ARM64 `.dmg`（签名公证就绪）、Windows NSIS/MSI 安装包、Linux AppImage/deb。
  - 自动化构建并校验三个发行产物：**极速轻量版**、**标准离线版 (~1GB)**、**Full 完整离线包 (`.texpack`, ~3.5GB)**。
- [ ] **崩溃恢复与用户手册**：
  - 异常退出未保存草稿自动恢复机制、内置离线快捷键速查与中文/英文新手文档。

**Phase 4 验收标准 (DoD)**：25+ 基准模板在标准离线版通过率 ≥ 96%、Full 离线版 100%；冷启动 < 1.5s；三档安装包可完整离线安装并运行。

---

### Phase 5（远期可选生态扩展）
在核心离线单机体验做到极致后，按需演进：
- **离线审阅套件**：边栏批注（Comments）与修订追踪（Track Changes），适配导师/合作者通过 Git 或压缩包异步审阅论文。
- **局域网零服务器实时协同**：基于 Yjs CRDT + mDNS/WebRTC，让同一实验室局域网内的合作者无需云端也能实时共同编辑一篇论文。
- **完全可选的本地 / BYOK AI 助手**：支持接入本地 Ollama / 视觉公式 OCR（截图转 LaTeX 公式）/ 报错一键解读，默认关闭、绝不联网上传用户论文。
- **多版本 TeX Live 切换器**：类似 Overleaf 的 TeX Live 2023/2024/2025/2026 引擎切换，用于编译年代久远的老论文源码。

---

## 3. 核心技术风险与缓解策略

| 风险项 | 影响程度 | 概率 | 缓解与应对方案 |
| :--- | :---: | :---: | :--- |
| **1. 离线 TeX 运行时跨平台重定位路径硬编码问题**（尤其是 Windows Perl / Ghostscript / `texmf.cnf` 与 macOS 动态库路径） | 高 | 中 | 借鉴 TinyTeX 与 MacTeX 可重定位构建实践，早期在 Phase 2 就建立纯净虚拟机/容器的断网冒烟测试，禁止依赖任何宿主机绝对路径 |
| **2. 隔离 `-outdir` 破坏特定宏包（`minted`、子目录 `\include`、`subfiles`、`epstopdf`）** | 高 | 高 | 预先在 `outdir` 镜像目录骨架 + 注入 `TEXINPUTS`/`BIBINPUTS` + `minted` 自动 `outputdir` 适配 + 提供项目级“原地编译并自动清理”一键兜底 |
| **3. TeX 报错日志千奇百怪导致解析遗漏或行号错位** | 中 | 高 | 强制注入 `max_print_line=10000` 和 `-file-line-error` 消除折行根因；建立覆盖 50+ 常见报错日志样本的单元测试库持续迭代 `latex-log-parser` |
| **4. Visual 模式处理复杂自定义宏时破坏用户排版源码** | 高 | 中 | 坚守“源码即真相 + CodeMirror 6 装饰器 WYSIWYM”路线，绝不做有损 AST 转换；不可识别的宏保持原样源码卡片展示 |
| **5. 安装包体积过大影响分发体验** | 中 | 中 | 采用 Zstd 高压缩打包 + 三档发行（轻量版 / 标准离线学术版 ~1GB / Full 完整离线包 `.texpack`），且支持增量挂载升级 |
| **6. 跨平台 WebView 差异（若选 Tauri 2，Linux WebKitGTK / macOS WKWebView 对 PDF.js 与字体渲染细节）** | 中 | 中 | Phase 1 即在目标平台上验证 PDF.js 缩放与 SyncTeX 坐标精度；若追求极速三端一致性，亦可在 Phase 0 选择 Electron |

---

## 4. 已确认决策记录（2026-12-30 锁定）

以下关键方向已确认，Phase 0 与 Phase 1（MVP）已正式落地：

1. **桌面框架选型**：**Tauri 2 (Rust + React/TypeScript)**。
2. **首批目标平台**：聚焦打磨 **macOS (Apple Silicon / aarch64)** 至生产可用。
3. **TeX 引擎验证顺序**：Phase 1 调用本机 `/Library/TeX/texbin` 快速跑通完整 IDE 闭环；Phase 2 实现内置离线 TeX 运行时打包器。
4. **交付节奏**：优先跑通 **左侧编辑 `.tex` + 右侧实时零闪烁预览 PDF** 的核心闭环（含文件树、大纲、多引擎编译、结构化报错、双向 SyncTeX、Overleaf `.zip` 互导、字数统计），随后按路线图依次交付全部高级功能。
5. **默认离线发行档位**：**标准离线版（~0.9–1.3 GB，内置 Top 95%+ 学术宏包与 CJK 中文字体）**。
