#!/usr/bin/env bash
# ==============================================================================
# MyLaTeX Independent Offline Relocatable Windows (x64) TeX Live + texlab Builder
#
# Runs directly on macOS / Linux to synthesize a 100% self-contained Windows x64
# TeX Live 2026 runtime (`bin/windows/*.exe`, bundled portable Strawberry Perl in
# `tlpkg/tlperl/`, `texlab.exe`, and slimmed `texmf-dist/`) with ZERO dependency
# on host MiKTeX, TeX Live, or Strawberry Perl on the target Windows PC!
#
# Usage:
#   bash scripts/tex-bundler/build-offline-runtime-windows.sh [target_dir]
# ==============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MAC_RUNTIME_SRC="${REPO_ROOT}/apps/desktop/src-tauri/bundled-runtime/texlive-runtime"
TARGET_DIR="${1:-${REPO_ROOT}/apps/desktop/src-tauri/bundled-runtime/texlive-runtime-windows}"
CACHE_DIR="${REPO_ROOT}/scripts/tex-bundler/.cache"

mkdir -p "${CACHE_DIR}" "$(dirname "${TARGET_DIR}")"

if [[ ! -d "${MAC_RUNTIME_SRC}/bin/universal-darwin" ]]; then
  echo "Base TeX Live 2026 tree not found at ${MAC_RUNTIME_SRC}; building base runtime first..."
  bash "${REPO_ROOT}/scripts/tex-bundler/build-offline-runtime.sh" standard "${MAC_RUNTIME_SRC}"
fi

WORK_DIR="$(mktemp -d -t mylatex-win-tex)"
trap 'rm -rf "${WORK_DIR}"' EXIT
STAGING="${WORK_DIR}/texlive-runtime-windows"

echo "=== [MyLaTeX Windows TeX Bundler] Synthesizing standalone Windows x64 TeX Live 2026 runtime ==="
echo "[1/5] Cloning slimmed TeX Live 2026 base tree..."
if ! cp -cRp "${MAC_RUNTIME_SRC}" "${STAGING}" 2>/dev/null; then
  rm -rf "${STAGING}"
  cp -Rp "${MAC_RUNTIME_SRC}" "${STAGING}"
fi

TLMGR_HOST="${STAGING}/bin/universal-darwin/tlmgr"
if [[ ! -x "${TLMGR_HOST}" ]]; then
  TLMGR_HOST="$(find "${STAGING}/bin" -maxdepth 2 -name tlmgr | head -n 1)"
fi
if [[ -z "${TLMGR_HOST}" || ! -x "${TLMGR_HOST}" ]]; then
  echo "ERROR: Could not find host tlmgr inside ${STAGING}/bin" >&2
  exit 1
fi

HOST_BIN_DIR="$(dirname "${TLMGR_HOST}")"
export PATH="${HOST_BIN_DIR}:/usr/bin:/bin:/usr/sbin:/sbin"
export TEXMFROOT="${STAGING}"
export TEXMFDIST="${STAGING}/texmf-dist"
export TEXMFLOCAL="${STAGING}/texmf-local"
export TEXMFSYSVAR="${STAGING}/texmf-var"
export TEXMFSYSCONFIG="${STAGING}/texmf-config"
export TEXMFVAR="${WORK_DIR}/texmf-var"
export TEXMFCONFIG="${WORK_DIR}/texmf-config"
export TEXMFHOME="${WORK_DIR}/texmf-home"
mkdir -p "${TEXMFVAR}" "${TEXMFCONFIG}" "${TEXMFHOME}"

echo "[2/5] Installing official TeX Live 2026 Windows binaries + portable tlperl via tlmgr..."
"${TLMGR_HOST}" option docfiles 0 >/dev/null 2>&1 || true
"${TLMGR_HOST}" option srcfiles 0 >/dev/null 2>&1 || true
"${TLMGR_HOST}" option autobackup 0 >/dev/null 2>&1 || true

if [[ -n "${CTAN_REPO:-}" ]]; then
  "${TLMGR_HOST}" option repository "${CTAN_REPO}"
fi

# Add the official TeX Live `windows` platform (downloads bin/windows/*.exe + tlpkg/tlperl/* + tlpkg/tlgs/*).
# Note: tlmgr exits non-zero if Unix-only helper scripts (e.g. xdvi, pdfjam) lack `.windows` packages,
# while still installing all Windows TeX binaries; step [5/5] strictly validates every required .exe!
"${TLMGR_HOST}" platform add windows || true

# Explicitly ensure Windows portable Perl (tlperl) & core wrapper binaries are present
"${TLMGR_HOST}" install tlperl.windows latexmk.windows chktex.windows texcount.windows biber.windows synctex.windows || true

WIN_BIN_DIR="${STAGING}/bin/windows"
if [[ ! -d "${WIN_BIN_DIR}" ]]; then
  echo "ERROR: Expected ${WIN_BIN_DIR} after 'tlmgr platform add windows'" >&2
  exit 1
fi

echo "[3/5] Downloading official texlab.exe (x86_64-windows) LSP server..."
TEXLAB_ZIP="${CACHE_DIR}/texlab-x86_64-windows.zip"
if [[ ! -s "${TEXLAB_ZIP}" ]]; then
  curl -L --fail --retry 3 -o "${TEXLAB_ZIP}" \
    "https://github.com/latex-lsp/texlab/releases/latest/download/texlab-x86_64-windows.zip"
fi
unzip -o -q "${TEXLAB_ZIP}" -d "${WIN_BIN_DIR}"
if [[ ! -f "${WIN_BIN_DIR}/texlab.exe" ]]; then
  echo "ERROR: texlab.exe not found after extracting ${TEXLAB_ZIP}" >&2
  exit 1
fi

echo "[4/5] Pruning macOS binaries & configuring Windows relocatable texmf.cnf..."
# Rebuild ls-R before removing host mktexlsr
"${HOST_BIN_DIR}/mktexlsr" >/dev/null 2>&1 || true
# Remove macOS binaries so the Windows bundle ships ONLY Windows executables
rm -rf "${STAGING}/bin/universal-darwin" "${STAGING}/bin/aarch64-darwin" "${STAGING}/bin/x86_64-darwin"
# Remove any doc/source bloat accidentally pulled in
rm -rf "${STAGING}/texmf-dist/doc" "${STAGING}/texmf-dist/source" 2>/dev/null || true
# Remove tlmgr backup/temp caches
rm -rf "${STAGING}/tlpkg/backups"/* 2>/dev/null || true

# Strip universal-darwin entries from texlive.tlpdb? Keeping texlive.tlpdb intact is fine for tlmgr.bat,
# and setting default platform marker ensures tlmgr.bat runs cleanly on Windows.
cat > "${STAGING}/texmf.cnf" <<'EOF'
% MyLaTeX Relocatable Offline Runtime Overrides (Windows x64)
TEXMFROOT = $SELFAUTOPARENT
TEXMFDIST = $TEXMFROOT/texmf-dist
TEXMFLOCAL = $TEXMFROOT/texmf-local
TEXMFSYSVAR = $TEXMFROOT/texmf-var
TEXMFSYSCONFIG = $TEXMFROOT/texmf-config
TEXMFVAR = $LOCALAPPDATA/MyLaTeX/texmf-var
TEXMFCONFIG = $LOCALAPPDATA/MyLaTeX/texmf-config
TEXMFHOME = $LOCALAPPDATA/MyLaTeX/texmf-home
max_print_line = 10000
error_line = 254
half_error_line = 238
openout_any = p
EOF

cat > "${STAGING}/mylatex-runtime.json" <<EOF
{
  "name": "MyLaTeX 内置离线 TeX (Windows x64)",
  "profile": "standard",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "arch": "x86_64",
  "os": "windows",
  "binRelDir": "bin/windows"
}
EOF

echo "[5/5] Verifying required Windows executables & moving atomically into ${TARGET_DIR}..."
REQUIRED_EXES=(
  "pdflatex.exe"
  "xelatex.exe"
  "lualatex.exe"
  "latexmk.exe"
  "bibtex.exe"
  "biber.exe"
  "synctex.exe"
  "chktex.exe"
  "texcount.exe"
  "texlab.exe"
  "tlmgr.bat"
)
for tool in "${REQUIRED_EXES[@]}"; do
  if [[ ! -f "${WIN_BIN_DIR}/${tool}" ]]; then
    echo "ERROR: Missing required Windows binary: ${WIN_BIN_DIR}/${tool}" >&2
    exit 1
  fi
done

if [[ ! -f "${STAGING}/tlpkg/tlperl/bin/perl.exe" ]]; then
  echo "WARNING: tlpkg/tlperl/bin/perl.exe not found — latexmk.exe requires bundled Perl!" >&2
  exit 1
fi

rm -rf "${TARGET_DIR}"
mv "${STAGING}" "${TARGET_DIR}"

echo ""
echo "=== Windows x64 Offline TeX Live 2026 + texlab.exe Runtime Ready ==="
du -sh "${TARGET_DIR}"
ls -lh "${TARGET_DIR}/bin/windows/pdflatex.exe" \
       "${TARGET_DIR}/bin/windows/xelatex.exe" \
       "${TARGET_DIR}/bin/windows/lualatex.exe" \
       "${TARGET_DIR}/bin/windows/latexmk.exe" \
       "${TARGET_DIR}/bin/windows/biber.exe" \
       "${TARGET_DIR}/bin/windows/synctex.exe" \
       "${TARGET_DIR}/bin/windows/chktex.exe" \
       "${TARGET_DIR}/bin/windows/texcount.exe" \
       "${TARGET_DIR}/bin/windows/texlab.exe" \
       "${TARGET_DIR}/tlpkg/tlperl/bin/perl.exe"
