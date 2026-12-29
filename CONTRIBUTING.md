# Contributing to MyLaTeX

感谢你对 **MyLaTeX** 的关注！无论是修复 Bug、补充学术模板、优化编辑器体验，还是完善 Windows / Linux 打包支持，我们都非常欢迎你的贡献。

## 开发环境要求

- **Node.js** 20+ 与 **pnpm** 9+
- **Rust** stable 工具链 (`rustup`, `cargo`)
- **macOS**：Xcode Command Line Tools (`xcode-select --install`)
- **Windows**：Visual Studio C++ Build Tools + WebView2 Runtime

## 本地开发流程

```bash
# 1. Fork 并克隆仓库
git clone https://github.com/Shukeke03/MyLaTeX.git
cd MyLaTeX

# 2. 安装前端依赖（自动复制 PDF.js 资源）
pnpm install

# 3. 启动桌面应用开发模式（支持前端热重载）
pnpm dev
```

> 如需构建完全独立、零系统 TeX 依赖的离线 TeX Live + `texlab` 运行时：
> - macOS：`pnpm bundle:tex`
> - Windows：`powershell -ExecutionPolicy Bypass -File scripts/tex-bundler/build-offline-runtime.ps1 -Profile standard`

## 提交前检查

提交 Pull Request 前，请尽量运行以下命令确保代码质量与回归测试通过：

```bash
# TypeScript 类型检查
pnpm typecheck

# 前端生产构建
pnpm build:web

# Rust 后端单元测试与 12 套官方模板端到端编译测试
pnpm test:rust
```

## Commit 规范建议

推荐使用 [Conventional Commits](https://www.conventionalcommits.org/) 风格：

- `feat:` 新功能（如新增模板、编辑器增强）
- `fix:` Bug 修复
- `docs:` 文档与 README 更新
- `refactor:` 代码重构
- `perf:` 性能优化
- `chore:` 构建脚本、依赖与 CI 维护

## 反馈问题

提交 Issue 时请尽量附带：
- 操作系统及架构（如 macOS Apple Silicon / Windows 11 x64）
- MyLaTeX 版本号
- 复现步骤、错误日志或最小可复现 `.tex` 示例
