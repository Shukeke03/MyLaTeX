# ==============================================================================
# MyLaTeX Native Windows PowerShell Offline TeX Live 2026 + texlab.exe Builder
#
# Run on any Windows 10/11 (x64) machine to build a 100% self-contained
# relocatable TeX Live 2026 + Strawberry Perl + texlab.exe runtime from CTAN.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\tex-bundler\build-offline-runtime.ps1
# ==============================================================================
param(
    [ValidateSet("standard", "full")]
    [string]$Profile = "standard",
    [string]$TargetDir = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
if ([string]::IsNullOrWhiteSpace($TargetDir)) {
    $TargetDir = Join-Path $RepoRoot "apps\desktop\src-tauri\bundled-runtime\texlive-runtime-windows"
}

$CacheDir = Join-Path $PSScriptRoot ".cache"
$ProfilesJson = Join-Path $PSScriptRoot "package-profiles.json"
New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null

$WorkDir = Join-Path ([System.IO.Path]::GetTempPath()) ("mylatex-win-tex-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
$StagingRoot = Join-Path $WorkDir "texlive-runtime-windows"
New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

try {
    Write-Host "=== [MyLaTeX Windows TeX Bundler] Building '$Profile' offline runtime ==="

    $InstallZip = Join-Path $CacheDir "install-tl.zip"
    if (-not (Test-Path $InstallZip)) {
        Write-Host "[1/6] Downloading TeX Live Windows network installer from CTAN..."
        Invoke-WebRequest -Uri "https://mirror.ctan.org/systems/texlive/tlnet/install-tl.zip" -OutFile $InstallZip
    }

    $InstallerDir = Join-Path $WorkDir "installer"
    Expand-Archive -Path $InstallZip -DestinationPath $InstallerDir -Force
    $InstallBat = Get-ChildItem -Path $InstallerDir -Filter "install-tl-windows.bat" -Recurse | Select-Object -First 1
    if (-not $InstallBat) {
        throw "Could not locate install-tl-windows.bat inside install-tl.zip"
    }

    $StagingSlash = $StagingRoot.Replace("\", "/")
    $ProfilePath = Join-Path $WorkDir "texlive.profile"
    @"
selected_scheme scheme-infraonly
TEXDIR $StagingSlash
TEXMFLOCAL $StagingSlash/texmf-local
TEXMFSYSCONFIG $StagingSlash/texmf-config
TEXMFSYSVAR $StagingSlash/texmf-var
TEXMFHOME `$LOCALAPPDATA/MyLaTeX/texmf-home
TEXMFCONFIG `$LOCALAPPDATA/MyLaTeX/texmf-config
TEXMFVAR `$LOCALAPPDATA/MyLaTeX/texmf-var
instopt_adjustpath 0
instopt_adjustrepo 1
instopt_letter 0
instopt_portable 1
instopt_write18_restricted 1
tlpdbopt_autobackup 0
tlpdbopt_install_docfiles 0
tlpdbopt_install_srcfiles 0
"@ | Set-Content -Path $ProfilePath -Encoding ASCII

    Write-Host "[2/6] Installing portable TeX Live Windows infrastructure..."
    & $InstallBat.FullName "--profile=$ProfilePath" "--no-interaction"
    if ($LASTEXITCODE -ne 0) { throw "install-tl-windows.bat failed with code $LASTEXITCODE" }

    $WinBin = Join-Path $StagingRoot "bin\windows"
    $Tlmgr = Join-Path $WinBin "tlmgr.bat"
    if (-not (Test-Path $Tlmgr)) { throw "tlmgr.bat not found at $Tlmgr" }

    Write-Host "[3/6] Installing '$Profile' collections & academic packages via tlmgr..."
    $Cfg = Get-Content $ProfilesJson -Raw | ConvertFrom-Json
    $ProfCfg = $Cfg.profiles.$Profile
    $PkgList = @($ProfCfg.collections) + @($ProfCfg.extraPackages)

    & $Tlmgr option docfiles 0
    & $Tlmgr option srcfiles 0
    & $Tlmgr option autobackup 0
    & $Tlmgr install @PkgList
    if ($LASTEXITCODE -ne 0) { throw "tlmgr install failed" }

    Write-Host "[4/6] Downloading official texlab.exe (x86_64-windows)..."
    $TexlabZip = Join-Path $CacheDir "texlab-x86_64-windows.zip"
    if (-not (Test-Path $TexlabZip)) {
        Invoke-WebRequest -Uri "https://github.com/latex-lsp/texlab/releases/latest/download/texlab-x86_64-windows.zip" -OutFile $TexlabZip
    }
    Expand-Archive -Path $TexlabZip -DestinationPath $WinBin -Force

    Write-Host "[5/6] Writing relocatable texmf.cnf & regenerating formats..."
    @"
% MyLaTeX Relocatable Offline Runtime Overrides (Windows x64)
TEXMFROOT = `$SELFAUTOPARENT
TEXMFDIST = `$TEXMFROOT/texmf-dist
TEXMFLOCAL = `$TEXMFROOT/texmf-local
TEXMFSYSVAR = `$TEXMFROOT/texmf-var
TEXMFSYSCONFIG = `$TEXMFROOT/texmf-config
TEXMFVAR = `$LOCALAPPDATA/MyLaTeX/texmf-var
TEXMFCONFIG = `$LOCALAPPDATA/MyLaTeX/texmf-config
TEXMFHOME = `$LOCALAPPDATA/MyLaTeX/texmf-home
max_print_line = 10000
error_line = 254
half_error_line = 238
openout_any = p
"@ | Set-Content -Path (Join-Path $StagingRoot "texmf.cnf") -Encoding UTF8

    & (Join-Path $WinBin "mktexlsr.exe")
    & (Join-Path $WinBin "fmtutil-sys.exe") --byfmt pdflatex
    & (Join-Path $WinBin "fmtutil-sys.exe") --byfmt xelatex
    & (Join-Path $WinBin "fmtutil-sys.exe") --byfmt lualatex
    & (Join-Path $WinBin "mktexlsr.exe")

    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $StagingRoot "texmf-dist\doc")
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $StagingRoot "texmf-dist\source")

    @{
        name = "MyLaTeX 内置离线 TeX (Windows x64)"
        profile = $Profile
        builtAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        arch = "x86_64"
        os = "windows"
        binRelDir = "bin/windows"
    } | ConvertTo-Json | Set-Content -Path (Join-Path $StagingRoot "mylatex-runtime.json") -Encoding UTF8

    Write-Host "[6/6] Moving runtime into $TargetDir..."
    if (Test-Path $TargetDir) { Remove-Item -Recurse -Force $TargetDir }
    New-Item -ItemType Directory -Force -Path (Split-Path $TargetDir -Parent) | Out-Null
    Move-Item -Path $StagingRoot -Destination $TargetDir

    Write-Host "=== SUCCESS! Windows x64 offline TeX + texlab.exe runtime ready at: $TargetDir ==="
}
finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $WorkDir
}
