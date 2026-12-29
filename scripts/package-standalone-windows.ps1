# ==============================================================================
# MyLaTeX Native Windows x64 Standalone Packager (PowerShell)
#
# Builds MyLaTeX.exe + NSIS Installer + Portable ZIP with embedded Windows
# TeX Live 2026 + texlab.exe + isolated compile smoke test.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\package-standalone-windows.ps1
# ==============================================================================
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$WinRuntime = Join-Path $RepoRoot "apps\desktop\src-tauri\bundled-runtime\texlive-runtime-windows"
$DistOut = Join-Path $RepoRoot "dist-windows"
$TauriConf = Get-Content (Join-Path $RepoRoot "apps\desktop\src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$Version = $TauriConf.version

if (-not (Test-Path (Join-Path $WinRuntime "bin\windows\pdflatex.exe"))) {
    Write-Host "[1/4] Building standalone Windows x64 TeX Live 2026 + texlab.exe runtime..."
    & (Join-Path $RepoRoot "scripts\tex-bundler\build-offline-runtime.ps1") -Profile standard -TargetDir $WinRuntime
} else {
    Write-Host "[1/4] Using existing Windows x64 offline TeX runtime at $WinRuntime"
}

Write-Host "[2/4] Building MyLaTeX Windows x64 NSIS Installer (with embedded TeX runtime)..."
Push-Location $RepoRoot
try {
    pnpm --filter @mylatex/desktop tauri build --bundles nsis --config apps/desktop/src-tauri/tauri.windows-bundle.conf.json
    if ($LASTEXITCODE -ne 0) { throw "tauri build failed" }
}
finally {
    Pop-Location
}

$ReleaseDir = Join-Path $RepoRoot "apps\desktop\src-tauri\target\release"
$ExePath = Join-Path $ReleaseDir "mylatex-desktop.exe"
if (-not (Test-Path $ExePath)) { throw "Expected binary not found at $ExePath" }

New-Item -ItemType Directory -Force -Path $DistOut | Out-Null
$NsisSetup = Get-ChildItem -Path (Join-Path $ReleaseDir "bundle\nsis") -Filter "*-setup.exe" | Select-Object -First 1
if ($NsisSetup) {
    Copy-Item $NsisSetup.FullName (Join-Path $DistOut "MyLaTeX_${Version}_x64-setup.exe") -Force
}

Write-Host "[3/4] Running isolated Windows TeX runtime smoke test (zero MiKTeX/system TeX)..."
$TmpVerify = Join-Path ([System.IO.Path]::GetTempPath()) ("mylatex-win-smoke-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Force -Path $TmpVerify | Out-Null
try {
    @"
\documentclass[11pt,a4paper]{ctexart}
\usepackage{amsmath,booktabs,hyperref}
\begin{document}
\section{MyLaTeX Windows 独立引擎验收}
验证零外部依赖：$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}$。
\end{document}
"@ | Set-Content -Path (Join-Path $TmpVerify "smoke.tex") -Encoding UTF8

    $WinBin = Join-Path $WinRuntime "bin\windows"
    $TlPerl = Join-Path $WinRuntime "tlpkg\tlperl\bin"
    $OldPath = $env:PATH
    $env:PATH = "$WinBin;$TlPerl;$env:SystemRoot\System32;$env:SystemRoot"
    $env:TEXMFROOT = $WinRuntime.Replace("\", "/")
    $env:TEXMFVAR = (Join-Path $TmpVerify "texmf-var").Replace("\", "/")
    $env:TEXMFCONFIG = (Join-Path $TmpVerify "texmf-config").Replace("\", "/")
    try {
        & (Join-Path $WinBin "latexmk.exe") -xelatex -synctex=1 -interaction=nonstopmode "-outdir=$($TmpVerify.Replace('\', '/'))" (Join-Path $TmpVerify "smoke.tex")
        if (-not (Test-Path (Join-Path $TmpVerify "smoke.pdf"))) { throw "Smoke compile did not produce smoke.pdf" }
        & (Join-Path $WinBin "texlab.exe") --version
        & (Join-Path $WinBin "chktex.exe") --version
    }
    finally {
        $env:PATH = $OldPath
    }
}
finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpVerify
}

Write-Host "[4/4] Packaging Portable Windows x64 ZIP..."
$StageRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("mylatex-win-port-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
$PortableDir = Join-Path $StageRoot "MyLaTeX-$Version-Windows-x64"
New-Item -ItemType Directory -Force -Path $PortableDir | Out-Null
try {
    Copy-Item $ExePath (Join-Path $PortableDir "MyLaTeX.exe") -Force
    $WebViewDll = Join-Path $ReleaseDir "WebView2Loader.dll"
    if (Test-Path $WebViewDll) { Copy-Item $WebViewDll $PortableDir -Force }
    Copy-Item $WinRuntime (Join-Path $PortableDir "texlive-runtime") -Recurse -Force

    $ZipOut = Join-Path $DistOut "MyLaTeX-$Version-Windows-x64-Portable.zip"
    if (Test-Path $ZipOut) { Remove-Item $ZipOut -Force }
    Compress-Archive -Path $PortableDir -DestinationPath $ZipOut -CompressionLevel Optimal
}
finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $StageRoot
}

Write-Host "=== Standalone Windows x64 Deliverables Ready in $DistOut ==="
Get-ChildItem $DistOut | Format-Table Name, Length
