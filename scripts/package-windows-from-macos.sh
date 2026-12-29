#!/usr/bin/env bash
# ==============================================================================
# MyLaTeX Standalone Windows (x64) Cross-Packager (Runs on macOS Apple Silicon)
#
# Produces TWO 100% offline, out-of-the-box Windows x64 deliverables under
# `dist-windows/` with ZERO MiKTeX / TeX Live / Strawberry Perl requirement:
#   1. `MyLaTeX_<version>_x64-setup.exe` — NSIS Windows Installer with embedded
#      TeX Live 2026 + texlab.exe + WebView2 bootstrapper + automatic .tex/.bib
#      default file associations + Start Menu / Desktop LX icon shortcuts.
#   2. `MyLaTeX-<version>-Windows-x64-Portable.zip` — Extract-and-run portable
#      folder (`MyLaTeX.exe` + `texlive-runtime/` + one-click `.tex` default-app
#      registry script `设为默认TeX打开软件.cmd`).
#
# Prerequisites on macOS:
#   rustup target add x86_64-pc-windows-msvc
#   brew install llvm nsis
#   cargo install --locked cargo-xwin
# ==============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WIN_RUNTIME="${REPO_ROOT}/apps/desktop/src-tauri/bundled-runtime/texlive-runtime-windows"
DIST_OUT="${REPO_ROOT}/dist-windows"
VERSION="$(node -e "console.log(require('${REPO_ROOT}/apps/desktop/src-tauri/tauri.conf.json').version)")"

LLVM_BIN="$(brew --prefix llvm)/bin"
LLD_BIN="$(brew --prefix lld)/bin"
export PATH="${LLD_BIN}:${LLVM_BIN}:${HOME}/.cargo/bin:/opt/homebrew/bin:${PATH}"

for req in cargo-xwin makensis clang-cl lld-link; do
  if ! command -v "${req}" >/dev/null 2>&1; then
    echo "ERROR: Missing prerequisite '${req}'. Run: brew install llvm lld nsis && cargo install --locked cargo-xwin" >&2
    exit 1
  fi
done

if [[ ! -f "${WIN_RUNTIME}/bin/windows/pdflatex.exe" || ! -f "${WIN_RUNTIME}/bin/windows/texlab.exe" ]]; then
  echo "[1/4] Building standalone Windows x64 TeX Live 2026 + texlab.exe runtime..."
  bash "${REPO_ROOT}/scripts/tex-bundler/build-offline-runtime-windows.sh" "${WIN_RUNTIME}"
else
  echo "[1/4] Using existing Windows x64 offline TeX runtime at ${WIN_RUNTIME}"
fi

echo "[2/4] Cross-compiling MyLaTeX Windows x64 release binary + NSIS installer..."
cd "${REPO_ROOT}"

# Tell `cc` crate (used by ring & rusqlite bundled SQLite) to use clang-cl + lld-link
export CC_x86_64_pc_windows_msvc="${LLVM_BIN}/clang-cl"
export CXX_x86_64_pc_windows_msvc="${LLVM_BIN}/clang-cl"
export AR_x86_64_pc_windows_msvc="${LLVM_BIN}/llvm-lib"
export CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="${LLD_BIN}/lld-link"

# Build NSIS installer WITH embedded Windows TeX Live 2026 + texlab.exe runtime
pnpm --filter @mylatex/desktop tauri build \
  --runner cargo-xwin \
  --target x86_64-pc-windows-msvc \
  --bundles nsis \
  --config "${REPO_ROOT}/apps/desktop/src-tauri/tauri.windows-bundle.conf.json"

TARGET_RELEASE="${REPO_ROOT}/apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release"
EXE_BIN="${TARGET_RELEASE}/mylatex-desktop.exe"
if [[ ! -f "${EXE_BIN}" ]]; then
  echo "ERROR: Expected Windows executable not found at ${EXE_BIN}" >&2
  exit 1
fi

mkdir -p "${DIST_OUT}"

NSIS_EXE="$(find "${TARGET_RELEASE}/bundle/nsis" -maxdepth 1 -name '*-setup.exe' | head -n 1 || true)"
if [[ -n "${NSIS_EXE}" && -f "${NSIS_EXE}" ]]; then
  cp -f "${NSIS_EXE}" "${DIST_OUT}/MyLaTeX_${VERSION}_x64-setup.exe"
  echo "  Copied NSIS installer -> ${DIST_OUT}/MyLaTeX_${VERSION}_x64-setup.exe"
else
  echo "ERROR: Expected NSIS installer not found under ${TARGET_RELEASE}/bundle/nsis" >&2
  exit 1
fi

echo "[3/4] Assembling Standalone Portable Windows x64 package (MyLaTeX.exe + texlive-runtime/)..."
STAGE_ROOT="$(mktemp -d -t mylatex-win-portable)"
trap 'rm -rf "${STAGE_ROOT}"' EXIT

PORTABLE_DIR="${STAGE_ROOT}/MyLaTeX-${VERSION}-Windows-x64"
mkdir -p "${PORTABLE_DIR}"

cp "${EXE_BIN}" "${PORTABLE_DIR}/MyLaTeX.exe"
if [[ -f "${TARGET_RELEASE}/WebView2Loader.dll" ]]; then
  cp "${TARGET_RELEASE}/WebView2Loader.dll" "${PORTABLE_DIR}/"
fi

# Embed the complete Windows TeX Live 2026 + texlab.exe + Strawberry Perl runtime side-by-side
if ! cp -cRp "${WIN_RUNTIME}" "${PORTABLE_DIR}/texlive-runtime" 2>/dev/null; then
  cp -Rp "${WIN_RUNTIME}" "${PORTABLE_DIR}/texlive-runtime"
fi

# One-click HKCU file-association registration helper for Portable users (no Admin required!)
# Note: ASCII filenames + CRLF endings ensure zero mojibake in Windows Explorer & cmd.exe.
cat > "${PORTABLE_DIR}/Register-TeX-Default-App.cmd" <<'EOF'
@echo off
chcp 65001 >nul
set "APP_EXE=%~dp0MyLaTeX.exe"
if not exist "%APP_EXE%" (
  echo [Error] MyLaTeX.exe not found in current folder.
  pause
  exit /b 1
)
echo Registering .tex / .ltx / .bib / .cls / .sty / .bst file associations to MyLaTeX...
reg add "HKCU\Software\Classes\MyLaTeX.Document" /ve /d "LaTeX Document (MyLaTeX)" /f >nul
reg add "HKCU\Software\Classes\MyLaTeX.Document\DefaultIcon" /ve /d "\"%APP_EXE%\",0" /f >nul
reg add "HKCU\Software\Classes\MyLaTeX.Document\shell\open\command" /ve /d "\"%APP_EXE%\" \"%%1\"" /f >nul
for %%E in (.tex .ltx .bib .cls .sty .bst) do (
  reg add "HKCU\Software\Classes\%%E" /ve /d "MyLaTeX.Document" /f >nul
)
echo.
echo [Done] File associations registered! Double-click any .tex or .bib file to open in MyLaTeX.
echo (If Windows 11 prompts once, choose MyLaTeX and click "Always".)
pause
EOF
perl -pi -e 's/\r?\n/\r\n/g' "${PORTABLE_DIR}/Register-TeX-Default-App.cmd"

cat > "${PORTABLE_DIR}/README-Windows.txt" <<'EOF'
MyLaTeX Windows x64 离线独立版 — 开箱即用说明
==================================================

1. 直接双击 MyLaTeX.exe 即可开始写作与离线编译，无需安装 MiKTeX、TeX Live 或 Strawberry Perl！
2. 本目录内已完整封装：
   - 精简学术版 TeX Live 2026 (pdfLaTeX / XeLaTeX / LuaLaTeX / latexmk / BibTeX / Biber / SyncTeX / ChkTeX / TeXcount)
   - 内置便携版 Perl (tlpkg\tlperl) 与 texlab.exe LSP 语言服务器
   - 12 套官方原版顶刊与 CCF-A 会议模板（Springer Nature / Science / NeurIPS / ICML / ICLR / CVPR / ACL / AAAI / ACM / LNCS / IEEE TPAMI / Elsevier AI）
3. 如需双击 .tex / .bib 文件默认用 MyLaTeX 打开：
   - 使用安装版 (MyLaTeX_*_x64-setup.exe) 时会自动注册；
   - 使用便携版时，双击本目录下的 Register-TeX-Default-App.cmd 即可（无需管理员权限）。
4. Windows 11 已自带 Edge WebView2；若在极旧的 Windows 10 上提示缺少 WebView2，请使用安装版或从微软官网安装 Evergreen WebView2 Runtime。
EOF
perl -pi -e 's/\r?\n/\r\n/g' "${PORTABLE_DIR}/README-Windows.txt"

PORTABLE_ZIP="${DIST_OUT}/MyLaTeX-${VERSION}-Windows-x64-Portable.zip"
rm -f "${PORTABLE_ZIP}"
(cd "${STAGE_ROOT}" && zip -r -q -6 "${PORTABLE_ZIP}" "MyLaTeX-${VERSION}-Windows-x64")

echo "[4/4] Verifying Windows PE64 binary & deliverables..."
file "${EXE_BIN}"
echo ""
echo "=== Standalone Windows x64 Deliverables Ready ==="
ls -lh "${DIST_OUT}"
