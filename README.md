<div align="center">

<img src="apps/desktop/src-tauri/icons/128x128@2x.png" width="96" height="96" alt="MyLaTeX Logo" />

# MyLaTeX

**离线、即开即用的 Overleaf 级 LaTeX 桌面写作工作室**

*Offline, Out-of-the-Box, Overleaf-Grade LaTeX Desktop Studio*

[![Release](https://img.shields.io/github/v/release/Shukeke03/MyLaTeX?include_prereleases&style=flat-square&color=2563eb)](https://github.com/Shukeke03/MyLaTeX/releases/latest)
[![Platform](https://img.shields.io/badge/platform-macOS%20(Apple%20Silicon)%20%7C%20Windows%20x64-111827?style=flat-square)](https://github.com/Shukeke03/MyLaTeX/releases/latest)
[![Tauri](https://img.shields.io/badge/Tauri-2.x-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Rust](https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)

[核心特性](#核心特性) · [界面预览](#界面预览) · [下载与安装](#下载与安装) · [Releases 下载页](https://github.com/Shukeke03/MyLaTeX/releases/latest) · [官方学术模板库](#内置-12-套顶刊与顶会官方模板) · [从源码构建](#从源码构建与开发) · [设计文档](#设计文档与项目结构)

<br />

<img src="docs/assets/workspace-light.png" alt="MyLaTeX 浅色工作区" width="100%" />

</div>

---

## 为什么选择 MyLaTeX？

把 Overleaf 级别的流畅学术写作体验与高模板兼容性带到本地桌面——**无需联网、无需手动安装配置 5GB+ 的 MacTeX / MiKTeX、打开即写、本地多核全速编译、数据 100% 留在自己电脑上**。

| 维度 | 传统本地工具 (TeXstudio / VS Code) | Overleaf (在线) | **MyLaTeX** |
| :--- | :--- | :--- | :--- |
| **开箱即用** | 需自行安装 5GB+ TeX Live 并折腾 PATH 与插件 | 浏览器打开即用 | **内置独立可重定位 TeX Live 2026 + `texlab`，安装即编** |
| **离线可用** | 依赖本地环境配置是否完整 | 强依赖网络，断网无法编译 | **100% 离线优先，断网全功能可用** |
| **编译速度 & 超时** | 视本地算力，无超时限制 | 免费版有严格编译超时限制 | **无编译超时限制，本地多核全速编译 + 增量零闪烁预览** |
| **版本历史 & 文献** | 需自行配置 Git / 外部文献同步工具 | 完整历史与 Zotero 同步需付费 | **内置本地自动历史快照、可视化 Diff、Git 面板与离线 Zotero 同步** |
| **数据隐私** | 本地存储 | 论文草稿托管在云端服务器 | **完全本地存储，适合未发表论文、涉密稿件与内网科研环境** |

---

## 核心特性

### 1. 零配置独立离线 TeX 引擎
- **零外部依赖**：独立打包可重定位的 **TeX Live 2026**（`pdflatex` / `xelatex` / `lualatex` / `latexmk` / `biber` / `synctex` / `chktex` / `texcount`）与 **`texlab` LSP**，无需安装 MacTeX、MiKTeX 或 Homebrew。
- **中文开箱即用**：内置 `ctex`、`xeCJK`、`biblatex-gb7714-2015`、`gbt7714` 与常用数学/排版宏包，自动检测中文文档并推荐 `XeLaTeX`。
- **宏包管理与离线扩展**：内置 TLPDB 离线宏包索引，缺失 `.sty`/`.cls` 时自动定位对应宏包，支持通过 `tlmgr` 一键安装、导入离线 `.texpack` 运行时或切换系统已有 TeX 发行版。

### 2. 双模编辑器 + `texlab` 语言服务
- **CodeMirror 6 专业源码编辑**：支持 CWL 宏包智能补全、跨文件 `\label`/`\ref`/`\cite` 提示、字体缩放、全局搜索与快速跳转（`Cmd/Ctrl + P`）。
- **无损可视化模式（Visual Mode）**：所见即所得式阅读与块级编辑，原生集成 **KaTeX** 行内与块级公式实时渲染，保留原始 LaTeX 源码结构不破坏格式。
- **完整 LSP 与代码诊断**：内置 `texlab` 提供跳转定义、查找所有引用、悬停文档与跨文件符号重命名；集成 **ChkTeX** 与离线学术英文拼写检查，支持一键快速修复。

### 3. 60fps 零闪烁 PDF 预览与双向 SyncTeX
- **双缓冲平滑渲染**：基于 PDF.js 的两阶段缩放机制（触控板捏合 / 滚轮流畅不卡顿，停稳后自动 HiDPI 锐化重绘），高倍缩放左侧零裁切。
- **双向精准定位**：源码与 PDF 双向 SyncTeX 跳转与高亮框反馈，支持弹出独立 PDF 窗口进行双屏写作。

### 4. 学术写作全流程工具链
- **本地版本历史 & 可视化 Diff**：每次编译成功自动留存快照，支持手动打标、逐行对比差异与单文件/整项目一键回滚。
- **内置 Git 协作面板**：直接在侧边栏完成 `git init`、暂存/取消暂存、单文件 Diff、提交、分支切换与远程 Pull/Push。
- **离线 Zotero 文献同步**：直接读取本机 `zotero.sqlite` 数据库（无需开启 Zotero 客户端或订阅云同步），按标题/作者检索并一键去重合并至项目 `.bib`。
- **Overleaf 双向无缝互导**：支持一键导入 / 导出标准 Overleaf ZIP 项目，内置 Linux 大小写敏感路径兼容性预检。
- **arXiv 一键投稿打包器**：自动检测 `.bbl` 就绪状态、清理注释、按需注入 `\pdfoutput=1`、剔除未引用冗余素材并导出 `.tar.gz` / `.zip` 投稿包。
- **可视化效率工具**：内置可视化三线表编辑器（`booktabs`）、KaTeX 数学符号与公式组合面板、剪贴板截图粘贴自动保存并生成 `figure` 代码、自定义快捷键与用户宏插件。

### 5. 内置 AI 学术写作助手（BYOK）
- 支持接入 **OpenAI 兼容接口** 与 **Google Gemini / AI Studio**（自带 API Key，客户端直连厂商接口，不经任何中转服务器）。
- 支持在线拉取可用模型列表、推理强度 / 思考等级配置，回复中的 LaTeX 代码块支持一键 **复制 / 插入 / 替换** 至编辑器。

---

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/workspace-dark-ai.png" alt="深色模式与 AI 学术助手" />
      <p align="center"><b>深色工作区 · AI 写作助手 · 离线 Zotero 与拼写检查</b></p>
    </td>
    <td width="50%">
      <img src="docs/assets/visual-mode-dark.png" alt="无损可视化编辑模式" />
      <p align="center"><b>无损 Visual 可视化模式 · KaTeX 公式渲染 · LSP 引用追踪</b></p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="docs/assets/template-gallery.png" alt="顶刊与 CCF-A 顶会官方模板库" />
      <p align="center"><b>内置 12 套顶刊与 CCF-A 顶会官方模板库（支持自定义生成路径与目录名）</b></p>
    </td>
  </tr>
</table>

---

## 内置 12 套顶刊与顶会官方模板

所有模板均经过独立离线环境的端到端编译回归测试，新建项目即可直接编译出 PDF：

| 分类 | 模板名称 | 内置核心样式 | 默认引擎 |
| :--- | :--- | :--- | :--- |
| **Nature / Science** | Springer Nature 官方期刊模板 | 官方原版 `sn-jnl.cls (v3.1)`、`sn-nature.bst` 等 | `pdfLaTeX` |
| **Nature / Science** | Science (AAAS) 官方期刊模板 | 官方原版 `scicite.sty`、`Science.bst` | `pdfLaTeX` |
| **CCF-A 顶会** | NeurIPS 2025 官方模板 | 官方原版 `neurips_2025.sty` | `pdfLaTeX` |
| **CCF-A 顶会** | ICML 2025 官方模板 | 官方原版 `icml2025.sty`、`icml2025.bst` | `pdfLaTeX` |
| **CCF-A 顶会** | ICLR 2026 官方模板 | 官方原版 `iclr2026_conference.sty`、`math_commands.tex` | `pdfLaTeX` |
| **CCF-A 顶会** | CVPR / ICCV 官方模板 | 官方原版 `cvpr.sty`、`ieeenat_fullname.bst` | `pdfLaTeX` |
| **CCF-A 顶会** | ACL / EMNLP 官方模板 | 官方原版 `acl.sty`、`acl_natbib.bst` | `pdfLaTeX` |
| **CCF-A 顶会** | AAAI 2026 官方模板 | 官方原版 `aaai2026.sty`、`aaai2026.bst` | `pdfLaTeX` |
| **CCF-A 顶会** | ACM 顶会 (SIGCOMM / SOSP / CHI) | 官方 CTAN `acmart.cls (sigconf)` | `pdfLaTeX` |
| **CCF-A 顶会** | Springer LNCS (CRYPTO / CAV / ECCV) | 官方 CTAN `llncs.cls`、`splncs04.bst` | `pdfLaTeX` |
| **CCF-A 顶刊** | IEEE TPAMI / TIP / TC / TON | 官方 CTAN `IEEEtran.cls`、`IEEEtran.bst` | `pdfLaTeX` |
| **CCF-A 顶刊** | Elsevier Artificial Intelligence | 官方 CTAN `elsarticle.cls`、`elsarticle-num.bst` | `pdfLaTeX` |

---

## 下载与安装

前往 [**GitHub Releases (v0.1.0)**](https://github.com/Shukeke03/MyLaTeX/releases/latest) 选择对应平台的独立离线安装包（均已内嵌完整 TeX Live 2026 + `texlab` 运行时，**无需另行安装 MacTeX / MiKTeX**）：

| 平台 | 版本类型 | 下载链接 | 体积 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| **macOS (Apple Silicon)** | 磁盘镜像 (`.dmg`) | [MyLaTeX-0.1.0-macOS-arm64.dmg](https://github.com/Shukeke03/MyLaTeX/releases/download/v0.1.0/MyLaTeX-0.1.0-macOS-arm64.dmg) | ~1.0 GB | 拖入 Applications 即可使用 |
| **Windows (x64)** | 安装版 (`.exe`) | [MyLaTeX_0.1.0_x64-setup.exe](https://github.com/Shukeke03/MyLaTeX/releases/download/v0.1.0/MyLaTeX_0.1.0_x64-setup.exe) | ~442 MB | 推荐，向导安装并自动关联 `.tex` / `.bib` 文件 |
| **Windows (x64)** | 绿色便携版 (`.zip`) | [MyLaTeX-0.1.0-Windows-x64-Portable.zip](https://github.com/Shukeke03/MyLaTeX/releases/download/v0.1.0/MyLaTeX-0.1.0-Windows-x64-Portable.zip) | ~621 MB | 免安装，解压后直接运行 `MyLaTeX.exe` |

### macOS (Apple Silicon)

1. 下载并双击 `MyLaTeX-0.1.0-macOS-arm64.dmg`，将 **MyLaTeX.app** 拖入 **Applications（应用程序）** 文件夹。
2. **首次启动说明（开源未签名应用）**：由于本开源项目未购买 Apple 开发者付费公证，macOS Gatekeeper 首次打开时可能会提示“已损坏”或“无法验证开发者”。请在终端执行以下单行命令移除隔离属性即可正常打开：

```bash
xattr -cr /Applications/MyLaTeX.app
```

### Windows (x64)

- **安装版（推荐）**：下载并运行 `MyLaTeX_0.1.0_x64-setup.exe`，按向导完成安装即可，自动注册 `.tex` / `.bib` / `.cls` / `.sty` 文件关联。
- **绿色便携版**：下载并解压 `MyLaTeX-0.1.0-Windows-x64-Portable.zip`，直接双击 `MyLaTeX.exe` 即可使用；如需双击 `.tex` 默认用 MyLaTeX 打开，可运行目录内的 `Register-TeX-Default-App.cmd`（无需管理员权限）。
- **首次启动说明**：如 Windows SmartScreen 弹出“Windows 已保护你的电脑”，点击 **“更多信息” → “仍要运行”** 即可（开源应用未购买商业代码签名证书）。Windows 11 已自带 Edge WebView2 Runtime。

---

## 从源码构建与开发

### 环境依赖

- **Node.js** `>= 20` & **pnpm** `>= 9`
- **Rust** `stable` 工具链（`cargo` / `rustc`）
- **macOS**：Xcode Command Line Tools
- **Windows**：Visual Studio C++ Build Tools & WebView2 Runtime

### 常用开发与打包命令

```bash
# 1. 克隆仓库并安装前端依赖（自动配置 PDF.js 静态资源）
git clone https://github.com/Shukeke03/MyLaTeX.git
cd MyLaTeX
pnpm install

# 2. 启动桌面应用开发模式（前端热重载）
pnpm dev

# 3. 类型检查与前端构建
pnpm typecheck
pnpm build:web

# 4. 运行 Rust 后端测试（含 12 套官方模板离线编译、SyncTeX、texlab、Zotero 等）
pnpm test:rust

# 5. 运行 UI 自动化审查测试（需 Playwright Chromium）
pnpm test:ui
```

### 打包完全独立的离线发行版

#### macOS (Apple Silicon)

```bash
# 如尚未构建离线 TeX 运行时，脚本会自动从 CTAN 拉取精简学术版并内嵌进 .app
bash scripts/package-standalone-app.sh --dmg
# 产物输出于: apps/desktop/src-tauri/target/release/bundle/dmg/MyLaTeX-macOS-Standalone-arm64.dmg
```

#### Windows (x64 PowerShell)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package-standalone-windows.ps1
# 产物输出于: dist-windows/ (含 NSIS 安装包与 Portable ZIP)
```

---

## 设计文档与项目结构

### 目录概览

```text
MyLaTeX/
├── apps/
│   └── desktop/
│       ├── src/                    # React 19 + TypeScript + CodeMirror 6 + PDF.js 前端
│       │   ├── features/           # 编辑器、Visual 模式、PDF 预览、AI 助手、Git/Zotero/arXiv 弹窗等
│       │   ├── store/              # Zustand 全局工作区状态管理
│       │   └── lib/                # Tauri IPC 封装与快捷键系统
│       ├── src-tauri/              # Tauri 2 + Rust 后端核心
│       │   ├── src/                # 编译调度、离线 TeX 探测、SyncTeX、texlab LSP、Git、Zotero、arXiv、AI 客户端
│       │   ├── official-templates/ # 官方顶刊/顶会原始样式资产
│       │   └── resources/          # 离线 TLPDB 宏包索引
│       └── tests/                  # Playwright UI 与 PDF 平滑缩放自动化审查
├── scripts/
│   ├── tex-bundler/                # 独立可重定位 TeX Live 2026 + texlab 离线构建脚本
│   ├── package-standalone-app.sh   # macOS 独立 .app / .dmg 打包与隔离冒烟测试
│   └── package-standalone-windows.ps1 # Windows 独立 NSIS / Portable ZIP 打包脚本
├── docs/                           # 产品 PRD、架构设计、TeX 兼容性与路线图文档
└── .github/workflows/              # Windows 自动化构建 CI
```

### 完整设计文档

1. **[01-PRD.md](docs/01-PRD.md)** — 产品需求文档与 Overleaf 功能逐项对标矩阵
2. **[02-ARCHITECTURE.md](docs/02-ARCHITECTURE.md)** — 系统分层架构与关键技术选型（ADR）
3. **[03-TEX-COMPATIBILITY.md](docs/03-TEX-COMPATIBILITY.md)** — 离线 TeX 引擎打包、中文排版与 Overleaf 兼容性方案
4. **[04-ROADMAP-PLAN.md](docs/04-ROADMAP-PLAN.md)** — 分阶段研发计划、里程碑与验证标准

---

## 技术栈

- **桌面框架**：[Tauri 2](https://v2.tauri.app/) (Rust + Native WebView)
- **前端界面**：React 19 · TypeScript · Vite 6 · Zustand · Lucide Icons
- **编辑与渲染**：CodeMirror 6 · PDF.js · KaTeX
- **后端与工具链**：Rust · Tokio · Rusqlite (离线 Zotero 读取) · TeX Live 2026 · `texlab` · `ChkTeX` · `TeXcount`

---

## 路线图

- [x] **Phase 0–1**：独立离线 TeX Live + `latexmk` 编译管线、CodeMirror 6 源码编辑、零闪烁 PDF.js + 双向 SyncTeX、Overleaf ZIP 互导
- [x] **Phase 2**：`texlab` LSP 全功能集成、TLPDB 离线宏包检索、12 套顶刊/CCF-A 顶会官方模板、双屏独立 PDF 预览、剪贴板粘贴插图
- [x] **Phase 3**：无损 Visual 可视化模式、可视化三线表编辑器、本地版本历史与 Diff、内置 Git 面板、离线 Zotero 同步、ChkTeX + 学术拼写检查
- [x] **Phase 4**：内置 AI 学术写作助手（OpenAI / Gemini）、arXiv 投稿打包器、数学符号面板、自定义快捷键与插件系统、系统文件关联
- [ ] **Phase 5**：macOS Universal (Intel + Apple Silicon) / Windows / Linux 自动化多平台 Release 与增量更新支持

---

## 参与贡献

欢迎提交 Issue 或 Pull Request！详细开发环境配置与提交流程请参见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开源协议与第三方致谢

- 本项目源代码采用 **[MIT License](LICENSE)** 开源。
- 感谢 [TeX Live](https://www.tug.org/texlive/)、[texlab](https://github.com/latex-lsp/texlab)、[Tauri](https://v2.tauri.app/)、[CodeMirror](https://codemirror.net/)、[PDF.js](https://mozilla.github.io/pdf.js/) 与 [KaTeX](https://katex.org/) 等优秀开源项目。
- `apps/desktop/src-tauri/official-templates/` 中收录的学术期刊与会议官方样式文件，其版权与许可协议仍归各原出版机构或组织所有（如 LPPL 及各会议/期刊官方 Author Kit 协议）；独立发行包内嵌的 TeX Live 与 `texlab` 运行时遵循其各自上游开源协议。
