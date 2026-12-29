#!/usr/bin/env bash
# ==============================================================================
# MyLaTeX Standalone macOS App Packager
#
# Builds MyLaTeX.app and embeds the 100% self-contained relocatable TeX Live +
# texlab runtime inside MyLaTeX.app/Contents/Resources/texlive-runtime using
# `ditto` (preserving every TeX symlink & executable permission bit).
#
# The resulting MyLaTeX.app works 100% offline with ZERO dependency on MacTeX,
# LaTeXiT, /Library/TeX, /usr/local/texlive, or Homebrew!
# ==============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUNTIME_SRC="${REPO_ROOT}/apps/desktop/src-tauri/bundled-runtime/texlive-runtime"
APP_BUNDLE="${REPO_ROOT}/apps/desktop/src-tauri/target/release/bundle/macos/MyLaTeX.app"
APP_RESOURCES_RUNTIME="${APP_BUNDLE}/Contents/Resources/texlive-runtime"

export PATH="${HOME}/.cargo/bin:${PATH}"

if [[ ! -d "${RUNTIME_SRC}/bin" ]]; then
  echo "[1/4] Embedded offline TeX runtime not found — building from CTAN..."
  bash "${REPO_ROOT}/scripts/tex-bundler/build-offline-runtime.sh" standard "${RUNTIME_SRC}"
else
  echo "[1/4] Using existing independent offline TeX runtime at ${RUNTIME_SRC}"
fi

echo "[2/4] Building MyLaTeX.app (frontend + Rust release binary)..."
cd "${REPO_ROOT}"
pnpm --filter @mylatex/desktop tauri build --bundles app

if [[ ! -d "${APP_BUNDLE}" ]]; then
  echo "ERROR: Expected app bundle not found at ${APP_BUNDLE}" >&2
  exit 1
fi

echo "[3/4] Embedding relocatable TeX + texlab runtime into MyLaTeX.app/Contents/Resources/..."
rm -rf "${APP_RESOURCES_RUNTIME}"
mkdir -p "${APP_BUNDLE}/Contents/Resources"
# Use APFS clonefile (`cp -cRp`) for sub-second symlink-preserving copy, falling back to `ditto`
if ! cp -cRp "${RUNTIME_SRC}" "${APP_RESOURCES_RUNTIME}" 2>/dev/null; then
  rm -rf "${APP_RESOURCES_RUNTIME}"
  ditto "${RUNTIME_SRC}" "${APP_RESOURCES_RUNTIME}"
fi

# Re-sign bundle ad-hoc so macOS Gatekeeper / local launch stays clean after adding resources
codesign --force --deep --sign - "${APP_BUNDLE}" >/dev/null 2>&1 || true

echo "[4/4] Running MacTeX-free isolated smoke test on embedded MyLaTeX.app runtime..."
EMBEDDED_BIN="$(find "${APP_RESOURCES_RUNTIME}/bin" -maxdepth 2 -name xelatex | head -n 1 | xargs dirname)"
if [[ -z "${EMBEDDED_BIN}" ]]; then
  echo "ERROR: Embedded xelatex not found inside ${APP_RESOURCES_RUNTIME}" >&2
  exit 1
fi

TMP_VERIFY="$(mktemp -d -t mylatex-app-verify)"
trap 'rm -rf "${TMP_VERIFY}"' EXIT

cat > "${TMP_VERIFY}/smoke.tex" <<'EOF'
\documentclass[11pt,a4paper]{ctexart}
\usepackage{amsmath,booktabs,hyperref}
\begin{document}
\section{MyLaTeX 独立内置引擎验收}
验证零外部 MacTeX 依赖：$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}$。
\end{document}
EOF

# Pure isolated PATH: ONLY embedded bin + /usr/bin:/bin (NO /Library/TeX, NO /opt/homebrew!)
env -i HOME="${HOME}" PATH="${EMBEDDED_BIN}:/usr/bin:/bin" \
  TEXMFROOT="${APP_RESOURCES_RUNTIME}" \
  TEXMFVAR="${TMP_VERIFY}/texmf-var" \
  TEXMFCONFIG="${TMP_VERIFY}/texmf-config" \
  "${EMBEDDED_BIN}/latexmk" -xelatex -synctex=1 -interaction=nonstopmode -outdir="${TMP_VERIFY}" "${TMP_VERIFY}/smoke.tex" >/dev/null

test -s "${TMP_VERIFY}/smoke.pdf"
test -s "${TMP_VERIFY}/smoke.synctex.gz"
env -i HOME="${HOME}" PATH="${EMBEDDED_BIN}:/usr/bin:/bin" "${EMBEDDED_BIN}/chktex" --version | head -n 1
env -i HOME="${HOME}" PATH="${EMBEDDED_BIN}:/usr/bin:/bin" "${EMBEDDED_BIN}/texlab" --version
env -i HOME="${HOME}" PATH="${EMBEDDED_BIN}:/usr/bin:/bin" "${EMBEDDED_BIN}/texcount" -ver | head -n 1

echo ""
echo "=== Standalone MyLaTeX.app Bundle Ready ==="
du -sh "${APP_BUNDLE}"
echo "App path: ${APP_BUNDLE}"

if [[ "${1:-}" == "--dmg" ]]; then
  DMG_DIR="${REPO_ROOT}/apps/desktop/src-tauri/target/release/bundle/dmg"
  DMG_STAGING="${TMP_VERIFY}/dmg-stage"
  DMG_OUT="${DMG_DIR}/MyLaTeX-macOS-Standalone-arm64.dmg"
  mkdir -p "${DMG_DIR}" "${DMG_STAGING}"
  ditto "${APP_BUNDLE}" "${DMG_STAGING}/MyLaTeX.app"
  ln -s /Applications "${DMG_STAGING}/Applications"
  rm -f "${DMG_OUT}"
  echo "Creating drag-to-Applications DMG at ${DMG_OUT}..."
  hdiutil create -volname "MyLaTeX" -srcfolder "${DMG_STAGING}" -ov -format UDZO "${DMG_OUT}"
  ls -lh "${DMG_OUT}"
fi
