#!/usr/bin/env bash
# ==============================================================================
# MyLaTeX Independent Offline Relocatable TeX Live Runtime Builder
#
# Builds a 100% self-contained, relocatable TeX Live + texlab runtime from CTAN
# with ZERO dependency on host MacTeX (/Library/TeX) or Homebrew at runtime.
#
# Usage:
#   ./scripts/tex-bundler/build-offline-runtime.sh [standard|full] [target_dir] [--archive <archive_dir>]
#
# Example (populate embedded runtime directly for MyLaTeX.app bundling):
#   ./scripts/tex-bundler/build-offline-runtime.sh standard apps/desktop/src-tauri/bundled-runtime/texlive-runtime
# ==============================================================================
set -euo pipefail

PROFILE="${1:-standard}"
TARGET_DIR="${2:-$(pwd)/apps/desktop/src-tauri/bundled-runtime/texlive-runtime}"
ARCHIVE_DIR=""
if [[ "${3:-}" == "--archive" && -n "${4:-}" ]]; then
  ARCHIVE_DIR="$4"
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROFILES_JSON="${SCRIPT_DIR}/package-profiles.json"

if [[ "$PROFILE" != "standard" && "$PROFILE" != "full" ]]; then
  echo "Usage: $0 [standard|full] [target_dir] [--archive <archive_dir>]" >&2
  exit 1
fi

# Strip any host MacTeX paths during build so we NEVER accidentally reference /Library/TeX
CLEAN_BUILD_PATH="/usr/bin:/bin:/usr/sbin:/sbin"
if [[ -d "/opt/homebrew/bin" ]]; then
  CLEAN_BUILD_PATH="/opt/homebrew/bin:${CLEAN_BUILD_PATH}"
fi
if [[ -d "/usr/local/bin" ]]; then
  CLEAN_BUILD_PATH="/usr/local/bin:${CLEAN_BUILD_PATH}"
fi
export PATH="${CLEAN_BUILD_PATH}"

CACHE_DIR="${SCRIPT_DIR}/.cache"
mkdir -p "$CACHE_DIR" "$(dirname "$TARGET_DIR")"

WORK_DIR="$(mktemp -d -t mylatex-tex-bundle)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Build directly inside final target directory (atomic swap on completion)
STAGING_ROOT="${WORK_DIR}/texlive-runtime"
mkdir -p "$STAGING_ROOT"

echo "=== [MyLaTeX TeX Bundler] Building '${PROFILE}' independent offline runtime ==="
echo "Staging root: ${STAGING_ROOT}"
echo "Final target: ${TARGET_DIR}"

# 1. Fetch install-tl-unx.tar.gz from CTAN (cached in scripts/tex-bundler/.cache)
INSTALL_TL_CACHE="${CACHE_DIR}/install-tl-unx.tar.gz"
if [[ ! -f "$INSTALL_TL_CACHE" ]]; then
  echo "[1/6] Downloading TeX Live network installer from CTAN..."
  curl -L --fail --retry 3 -o "$INSTALL_TL_CACHE" \
    "https://mirror.ctan.org/systems/texlive/tlnet/install-tl-unx.tar.gz"
else
  echo "[1/6] Reusing cached install-tl-unx.tar.gz..."
fi

mkdir -p "${WORK_DIR}/installer"
tar -xzf "$INSTALL_TL_CACHE" -C "${WORK_DIR}/installer" --strip-components=1

# 2. Write portable, relocatable texlive.profile (no doc/src bloat!)
cat > "${WORK_DIR}/texlive.profile" <<EOF
selected_scheme scheme-infraonly
TEXDIR ${STAGING_ROOT}
TEXMFLOCAL ${STAGING_ROOT}/texmf-local
TEXMFSYSCONFIG ${STAGING_ROOT}/texmf-config
TEXMFSYSVAR ${STAGING_ROOT}/texmf-var
TEXMFHOME ~/Library/Application Support/MyLaTeX/texmf-home
TEXMFCONFIG ~/Library/Application Support/MyLaTeX/texmf-config
TEXMFVAR ~/Library/Application Support/MyLaTeX/texmf-var
instopt_adjustpath 0
instopt_adjustrepo 1
instopt_letter 0
instopt_portable 1
instopt_write18_restricted 1
tlpdbopt_autobackup 0
tlpdbopt_install_docfiles 0
tlpdbopt_install_srcfiles 0
EOF

echo "[2/6] Installing portable TeX Live base infrastructure (independent of MacTeX)..."
if [[ -n "${CTAN_REPO:-}" ]]; then
  /usr/bin/perl "${WORK_DIR}/installer/install-tl" --profile="${WORK_DIR}/texlive.profile" --no-interaction "--repository=${CTAN_REPO}"
else
  /usr/bin/perl "${WORK_DIR}/installer/install-tl" --profile="${WORK_DIR}/texlive.profile" --no-interaction
fi

TLMGR_BIN="$(find "${STAGING_ROOT}/bin" -name tlmgr -maxdepth 3 | head -n 1)"
if [[ -z "$TLMGR_BIN" ]]; then
  echo "ERROR: tlmgr not found under ${STAGING_ROOT}/bin" >&2
  exit 1
fi
BIN_DIR="$(dirname "$TLMGR_BIN")"
export PATH="${BIN_DIR}:/usr/bin:/bin:/usr/sbin:/sbin"

echo "[3/6] Installing '${PROFILE}' collections & academic packages via tlmgr..."
PACKAGES=$(/usr/bin/python3 -c "
import json
with open('${PROFILES_JSON}', 'r', encoding='utf-8') as f:
    p = json.load(f)['profiles']['${PROFILE}']
print(' '.join(p['collections'] + p['extraPackages']))
")
"$TLMGR_BIN" option docfiles 0
"$TLMGR_BIN" option srcfiles 0
"$TLMGR_BIN" option autobackup 0
"$TLMGR_BIN" install $PACKAGES

echo "[4/6] Configuring relocatable texmf.cnf & bundling standalone texlab LSP..."
# Ensure relocatable overrides work even when MyLaTeX.app lives in read-only /Applications
cat > "${STAGING_ROOT}/texmf.cnf" <<'EOF'
% MyLaTeX Relocatable Offline Runtime Overrides
TEXMFROOT = $SELFAUTOPARENT
TEXMFDIST = $TEXMFROOT/texmf-dist
TEXMFLOCAL = $TEXMFROOT/texmf-local
TEXMFSYSVAR = $TEXMFROOT/texmf-var
TEXMFSYSCONFIG = $TEXMFROOT/texmf-config
TEXMFVAR = ~/Library/Application Support/MyLaTeX/texmf-var
TEXMFCONFIG = ~/Library/Application Support/MyLaTeX/texmf-config
TEXMFHOME = ~/Library/Application Support/MyLaTeX/texmf-home
max_print_line = 10000
error_line = 254
half_error_line = 238
openout_any = p
EOF

# Bundle standalone texlab binary (zero Homebrew dylib dependency)
TEXLAB_SRC=""
if [[ -x "/opt/homebrew/bin/texlab" ]]; then
  TEXLAB_SRC="/opt/homebrew/bin/texlab"
elif [[ -x "/usr/local/bin/texlab" ]]; then
  TEXLAB_SRC="/usr/local/bin/texlab"
elif [[ -x "${HOME}/.cargo/bin/texlab" ]]; then
  TEXLAB_SRC="${HOME}/.cargo/bin/texlab"
fi

if [[ -n "$TEXLAB_SRC" ]]; then
  cp "$TEXLAB_SRC" "${BIN_DIR}/texlab"
  chmod +x "${BIN_DIR}/texlab"
  echo "  Bundled standalone texlab into ${BIN_DIR}/texlab"
else
  echo "  Host texlab not found; downloading official macOS arm64 release..."
  TEXLAB_TGZ="${CACHE_DIR}/texlab-aarch64-macos.tar.gz"
  curl -L --fail --retry 3 -o "$TEXLAB_TGZ" \
    "https://github.com/latex-lsp/texlab/releases/latest/download/texlab-aarch64-macos.tar.gz"
  tar -xzf "$TEXLAB_TGZ" -C "${BIN_DIR}"
  chmod +x "${BIN_DIR}/texlab"
  echo "  Downloaded & bundled texlab into ${BIN_DIR}/texlab"
fi

echo "[5/6] Rebuilding ls-R database & pre-generating formats (pdflatex / xelatex / lualatex)..."
"${BIN_DIR}/mktexlsr"
"${BIN_DIR}/fmtutil-sys" --byfmt pdflatex >/dev/null 2>&1 || true
"${BIN_DIR}/fmtutil-sys" --byfmt xelatex >/dev/null 2>&1 || true
"${BIN_DIR}/fmtutil-sys" --byfmt lualatex >/dev/null 2>&1 || true
"${BIN_DIR}/fmtutil-sys" --byfmt latex >/dev/null 2>&1 || true
"${BIN_DIR}/mktexlsr"

# Clean any accidentally installed doc/source trees to keep bundle lean
rm -rf "${STAGING_ROOT}/texmf-dist/doc" "${STAGING_ROOT}/texmf-dist/source" 2>/dev/null || true
"${BIN_DIR}/mktexlsr"

# Write runtime manifest
cat > "${STAGING_ROOT}/mylatex-runtime.json" <<EOF
{
  "name": "MyLaTeX 内置离线 TeX (${PROFILE})",
  "profile": "${PROFILE}",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "arch": "$(uname -m)",
  "os": "$(uname -s | tr '[:upper:]' '[:lower:]')",
  "binRelDir": "${BIN_DIR#${STAGING_ROOT}/}"
}
EOF

# Move atomically into TARGET_DIR (preserving all symlinks!)
rm -rf "$TARGET_DIR"
mkdir -p "$(dirname "$TARGET_DIR")"
mv "$STAGING_ROOT" "$TARGET_DIR"

echo "[6/6] Verifying 100% MacTeX-free isolated compilation..."
FINAL_BIN="${TARGET_DIR}/${BIN_DIR#${STAGING_ROOT}/}"
VERIFY_DIR="${WORK_DIR}/verify"
mkdir -p "$VERIFY_DIR"
cat > "${VERIFY_DIR}/test.tex" <<'EOF'
\documentclass{ctexart}
\usepackage{amsmath,booktabs}
\begin{document}
\section{内置离线 TeX 验证}
$E = mc^2$
\end{document}
EOF

env -i HOME="$HOME" PATH="${FINAL_BIN}:/usr/bin:/bin" \
  "${FINAL_BIN}/latexmk" -xelatex -interaction=nonstopmode -outdir="${VERIFY_DIR}" "${VERIFY_DIR}/test.tex" >/dev/null
test -s "${VERIFY_DIR}/test.pdf"
env -i HOME="$HOME" PATH="${FINAL_BIN}:/usr/bin:/bin" "${FINAL_BIN}/chktex" --version | head -n 1
env -i HOME="$HOME" PATH="${FINAL_BIN}:/usr/bin:/bin" "${FINAL_BIN}/texlab" --version

echo "Runtime size:"
du -sh "$TARGET_DIR"

if [[ -n "$ARCHIVE_DIR" ]]; then
  mkdir -p "$ARCHIVE_DIR"
  ARCHIVE_PATH="${ARCHIVE_DIR}/mylatex-texlive-${PROFILE}-$(uname -m).texpack.tar.gz"
  echo "Archiving optional .texpack to ${ARCHIVE_PATH}..."
  tar -czf "$ARCHIVE_PATH" -C "$(dirname "$TARGET_DIR")" "$(basename "$TARGET_DIR")"
  ls -lh "$ARCHIVE_PATH"
fi

echo "=== SUCCESS! Independent offline TeX + texlab runtime ready at: ${TARGET_DIR} ==="
