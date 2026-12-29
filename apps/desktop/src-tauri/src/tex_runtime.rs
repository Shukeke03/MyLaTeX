use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::RwLock;

#[cfg(windows)]
use flate2::read::GzDecoder;
use once_cell::sync::Lazy;
use regex::Regex;
#[cfg(windows)]
use tar::Archive;
use zip::ZipArchive;

use crate::models::{CompilerEngine, TexRuntimeInfo};
use crate::package_resolver;

static MAGIC_PROGRAM_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?im)^%\s*!TEX\s+(?:TS-)?program\s*=\s*([a-zA-Z0-9_-]+)").unwrap());

/// User-selected override for active TeX runtime bin directory.
static ACTIVE_TEX_BIN_OVERRIDE: Lazy<RwLock<Option<PathBuf>>> = Lazy::new(|| RwLock::new(None));

/// Prevents flashing CMD console windows when spawning CLI tools from a Windows GUI app.
#[cfg(windows)]
pub fn hide_console_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub fn hide_console_window(_cmd: &mut Command) {}

/// Async (`tokio::process::Command`) variant of `hide_console_window`.
#[cfg(windows)]
pub fn hide_console_window_tokio(cmd: &mut tokio::process::Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub fn hide_console_window_tokio(_cmd: &mut tokio::process::Command) {}

/// Strips Windows `\\?\` extended-length path prefixes returned by `fs::canonicalize()`
/// so file URIs (`texlab`), SyncTeX paths, and UI labels stay clean and consistent.
pub fn clean_path_for_display(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let s = path.to_string_lossy();
        if let Some(unc) = s.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{}", unc));
        }
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(stripped);
        }
    }
    path.to_path_buf()
}

/// Resolves an executable inside `dir`, handling Windows `.exe` / `.bat` / `.cmd` suffixes cleanly.
pub fn find_tool_in_dir(dir: &Path, tool_name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        for ext in [".exe", ".bat", ".cmd", ""] {
            let cand = dir.join(format!("{}{}", tool_name, ext));
            if cand.is_file() {
                return Some(cand);
            }
        }
        None
    }
    #[cfg(not(windows))]
    {
        let cand = dir.join(tool_name);
        if cand.is_file() {
            Some(cand)
        } else {
            None
        }
    }
}

/// Converts a filesystem path into TeX-friendly forward-slash notation on Windows
/// (prevents kpathsea & Perl `latexmk` from misinterpreting backslashes).
pub fn to_tex_path_string(path: &Path) -> String {
    let cleaned = clean_path_for_display(path);
    #[cfg(windows)]
    {
        cleaned.to_string_lossy().replace('\\', "/")
    }
    #[cfg(not(windows))]
    {
        cleaned.to_string_lossy().to_string()
    }
}

pub fn app_support_root() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(env::temp_dir)
        .join("MyLaTeX")
}

pub fn managed_runtimes_root() -> PathBuf {
    app_support_root().join("runtimes")
}

/// Locates `texlive-runtime` embedded directly inside:
/// - macOS bundle: `MyLaTeX.app/Contents/Resources/texlive-runtime`
/// - Windows NSIS/MSI install or Portable folder: `<exe_dir>/texlive-runtime` or `<exe_dir>/resources/texlive-runtime`
pub fn app_bundle_runtime_root() -> Option<PathBuf> {
    let exe = env::current_exe().ok()?;

    // 1. Side-by-side with executable (Windows Portable / NSIS installer layout)
    if let Some(exe_dir) = exe.parent() {
        for rel in ["texlive-runtime", "resources/texlive-runtime", "Resources/texlive-runtime"] {
            let cand = exe_dir.join(rel);
            if cand.join("bin").is_dir() {
                return Some(clean_path_for_display(&cand));
            }
        }
    }

    // 2. macOS `.app/Contents/Resources/texlive-runtime` or parent-relative resources
    if let Some(contents_dir) = exe.parent().and_then(|p| p.parent()) {
        for rel in ["Resources/texlive-runtime", "resources/texlive-runtime"] {
            let cand = contents_dir.join(rel);
            if cand.join("bin").is_dir() {
                return Some(clean_path_for_display(&cand));
            }
        }
    }

    None
}

/// Locates workspace dev embedded runtime (`apps/desktop/src-tauri/bundled-runtime/texlive-runtime[-windows]`)
/// so `cargo test` and `tauri dev` run 100% independently of host TeX distributions.
pub fn dev_bundled_runtime_root() -> Option<PathBuf> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let base = manifest_dir.join("bundled-runtime");

    #[cfg(windows)]
    let candidates = ["texlive-runtime-windows", "texlive-runtime"];
    #[cfg(not(windows))]
    let candidates = ["texlive-runtime"];

    for name in candidates {
        let candidate = base.join(name);
        if candidate.join("bin").is_dir() {
            return Some(clean_path_for_display(&candidate));
        }
    }
    None
}

fn dir_has_tex_engine(dir: &Path) -> bool {
    find_tool_in_dir(dir, "pdflatex").is_some()
        || find_tool_in_dir(dir, "xelatex").is_some()
        || find_tool_in_dir(dir, "lualatex").is_some()
}

fn find_arch_bin_under(rt_root: &Path) -> Option<PathBuf> {
    let bin_parent = rt_root.join("bin");
    if !bin_parent.is_dir() {
        return None;
    }

    // Prioritize current OS native architecture directory when multi-platform bin/ exists
    #[cfg(windows)]
    let preferred = ["windows", "win32", "x86_64-windows"];
    #[cfg(target_os = "macos")]
    let preferred = ["universal-darwin", "aarch64-darwin", "x86_64-darwin"];
    #[cfg(all(not(windows), not(target_os = "macos")))]
    let preferred = ["x86_64-linux", "aarch64-linux"];

    for name in preferred {
        let cand = bin_parent.join(name);
        if cand.is_dir() && dir_has_tex_engine(&cand) {
            return Some(clean_path_for_display(&cand));
        }
    }

    let entries = fs::read_dir(&bin_parent).ok()?;
    for entry in entries.flatten() {
        let cand = entry.path();
        if cand.is_dir() && dir_has_tex_engine(&cand) {
            return Some(clean_path_for_display(&cand));
        }
    }
    None
}

fn read_runtime_label(rt_root: &Path, fallback: &str) -> String {
    let manifest = rt_root.join("mylatex-runtime.json");
    if let Ok(txt) = fs::read_to_string(manifest) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&txt) {
            if let Some(name) = val.get("name").and_then(|v| v.as_str()) {
                if !name.trim().is_empty() {
                    return name.trim().to_string();
                }
            }
        }
    }
    fallback.to_string()
}

pub fn set_active_tex_bin(bin_dir: Option<String>) -> Result<TexRuntimeInfo, String> {
    if let Some(dir_str) = bin_dir {
        let p = PathBuf::from(&dir_str);
        if !p.is_dir() {
            return Err(format!("TeX bin 目录不存在: {}", dir_str));
        }
        if !dir_has_tex_engine(&p) {
            return Err(format!("该目录中未找到 pdflatex/xelatex/lualatex: {}", dir_str));
        }
        if let Ok(mut guard) = ACTIVE_TEX_BIN_OVERRIDE.write() {
            *guard = Some(p);
        }
    } else if let Ok(mut guard) = ACTIVE_TEX_BIN_OVERRIDE.write() {
        *guard = None;
    }
    Ok(detect_tex_runtime())
}

/// Scans for imported relocatable offline TeX runtimes in `<app_support>/runtimes/`
fn discover_managed_runtimes() -> Vec<(String, PathBuf, bool)> {
    let mut found = Vec::new();
    let root = managed_runtimes_root();
    if let Ok(entries) = fs::read_dir(&root) {
        let mut dirs_vec: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        dirs_vec.sort();
        for rt_dir in dirs_vec {
            let default_label = rt_dir
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| format!("离线扩展包 ({})", s))
                .unwrap_or_else(|| "离线扩展 TeX".to_string());
            let label = read_runtime_label(&rt_dir, &default_label);
            if let Some(bin_dir) = find_arch_bin_under(&rt_dir) {
                found.push((label, bin_dir, true));
            }
        }
    }
    found
}

/// Candidate TeX Live binary directories ordered strictly by self-contained priority:
/// 1. User manual override
/// 2. App-embedded offline TeX runtime (macOS `.app/Contents/Resources/texlive-runtime` or Windows `<exe_dir>/texlive-runtime`)
/// 3. Dev-embedded offline TeX runtime (`src-tauri/bundled-runtime/texlive-runtime`)
/// 4. Imported `.texpack` runtimes (`<app_support>/runtimes/`)
/// 5. Host system TeX fallback (only used if no self-contained bundle is present)
pub fn candidate_tex_bin_dirs() -> Vec<(String, PathBuf, bool)> {
    let mut dirs = Vec::new();

    if let Ok(guard) = ACTIVE_TEX_BIN_OVERRIDE.read() {
        if let Some(ref custom) = *guard {
            let is_reloc = relocatable_root_for_bin(custom).is_some();
            dirs.push((
                if is_reloc {
                    "内置/托管离线 TeX".to_string()
                } else {
                    "自定义 TeX Live".to_string()
                },
                custom.clone(),
                is_reloc,
            ));
        }
    }

    // Priority 1: Embedded directly inside installed/portable app bundle
    if let Some(app_rt) = app_bundle_runtime_root() {
        if let Some(bin_dir) = find_arch_bin_under(&app_rt) {
            let label = read_runtime_label(&app_rt, "MyLaTeX 内置离线 TeX");
            dirs.push((label, bin_dir, true));
        }
    }

    // Priority 2: Dev/test embedded runtime inside workspace
    if let Some(dev_rt) = dev_bundled_runtime_root() {
        if let Some(bin_dir) = find_arch_bin_under(&dev_rt) {
            let label = read_runtime_label(&dev_rt, "MyLaTeX 内置离线 TeX");
            dirs.push((label, bin_dir, true));
        }
    }

    // Priority 3: Imported relocatable offline runtimes (.texpack imports)
    dirs.extend(discover_managed_runtimes());

    // Priority 4: OS-native system TeX distributions (fallback only)
    #[cfg(windows)]
    {
        for drive in ["C:", "D:"] {
            let tl_base = PathBuf::from(format!(r"{}\texlive", drive));
            if let Ok(entries) = fs::read_dir(&tl_base) {
                let mut years: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| p.is_dir())
                    .collect();
                years.sort();
                years.reverse();
                for year in years {
                    let yname = year
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("TeX Live");
                    for arch in ["windows", "win32"] {
                        let bin = year.join("bin").join(arch);
                        if bin.is_dir() {
                            dirs.push((format!("TeX Live {}", yname), bin, false));
                            break;
                        }
                    }
                }
            }
        }
        if let Some(local_app) = dirs::data_local_dir() {
            let miktex_user = local_app
                .join("Programs")
                .join("MiKTeX")
                .join("miktex")
                .join("bin")
                .join("x64");
            if miktex_user.is_dir() {
                dirs.push(("MiKTeX (用户)".to_string(), miktex_user, false));
            }
        }
        for miktex_sys in [
            r"C:\Program Files\MiKTeX\miktex\bin\x64",
            r"C:\Program Files (x86)\MiKTeX\miktex\bin\x64",
        ] {
            let p = PathBuf::from(miktex_sys);
            if p.is_dir() {
                dirs.push(("MiKTeX (系统)".to_string(), p, false));
            }
        }
        if let Ok(path_env) = env::var("PATH") {
            for seg in env::split_paths(&path_env) {
                if seg.is_dir() && dir_has_tex_engine(&seg) {
                    dirs.push(("System PATH TeX".to_string(), seg, false));
                }
            }
        }
    }

    #[cfg(not(windows))]
    {
        dirs.push((
            "System TeX Live".to_string(),
            PathBuf::from("/Library/TeX/texbin"),
            false,
        ));

        if let Ok(entries) = fs::read_dir("/usr/local/texlive") {
            let mut years: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect();
            years.sort();
            years.reverse();
            for year in years {
                let universal = year.join("bin").join("universal-darwin");
                if universal.is_dir() {
                    let yname = year
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("TeX Live");
                    dirs.push((format!("TeX Live {}", yname), universal, false));
                }
            }
        }

        dirs.push(("Homebrew".to_string(), PathBuf::from("/opt/homebrew/bin"), false));
        dirs.push(("Local Bin".to_string(), PathBuf::from("/usr/local/bin"), false));
    }

    dirs
}

pub fn detect_texlab_binary() -> Option<PathBuf> {
    // 1. Check active user override runtime first
    if let Ok(guard) = ACTIVE_TEX_BIN_OVERRIDE.read() {
        if let Some(ref bin) = *guard {
            if let Some(sidecar) = find_tool_in_dir(bin, "texlab") {
                return Some(sidecar);
            }
        }
    }

    // 2. Check App Bundle embedded runtime (zero external dependency!)
    if let Some(app_rt) = app_bundle_runtime_root() {
        if let Some(bin) = find_arch_bin_under(&app_rt) {
            if let Some(sidecar) = find_tool_in_dir(&bin, "texlab") {
                return Some(sidecar);
            }
        }
    }

    // 3. Check Dev bundled runtime
    if let Some(dev_rt) = dev_bundled_runtime_root() {
        if let Some(bin) = find_arch_bin_under(&dev_rt) {
            if let Some(sidecar) = find_tool_in_dir(&bin, "texlab") {
                return Some(sidecar);
            }
        }
    }

    // 4. Check imported managed runtimes
    for (_, bin_dir, _) in discover_managed_runtimes() {
        if let Some(sidecar) = find_tool_in_dir(&bin_dir, "texlab") {
            return Some(sidecar);
        }
    }

    // 5. Fallback to host paths
    let mut candidate_dirs: Vec<PathBuf> = Vec::new();
    #[cfg(windows)]
    {
        if let Some(home) = dirs::home_dir() {
            candidate_dirs.push(home.join(".cargo").join("bin"));
            candidate_dirs.push(home.join("scoop").join("shims"));
        }
        if let Some(local) = dirs::data_local_dir() {
            candidate_dirs.push(local.join("Programs").join("texlab"));
        }
    }
    #[cfg(not(windows))]
    {
        candidate_dirs.push(PathBuf::from("/opt/homebrew/bin"));
        candidate_dirs.push(PathBuf::from("/usr/local/bin"));
        candidate_dirs.push(PathBuf::from("/Library/TeX/texbin"));
        if let Some(home) = dirs::home_dir() {
            candidate_dirs.push(home.join(".cargo").join("bin"));
        }
    }
    if let Ok(path_env) = env::var("PATH") {
        candidate_dirs.extend(env::split_paths(&path_env));
    }

    for dir in candidate_dirs {
        if let Some(found) = find_tool_in_dir(&dir, "texlab") {
            return Some(found);
        }
    }
    None
}

/// If `bin_dir` belongs to a self-contained relocatable bundle (`<root>/bin/<arch>` containing
/// `mylatex-runtime.json` or inside app bundle / dev bundle / managed runtimes),
/// returns `<root>` so all TeX tools execute completely isolated from host TeX installations.
pub fn relocatable_root_for_bin(bin_dir: &Path) -> Option<PathBuf> {
    let root = bin_dir.parent()?.parent()?;
    if root.join("mylatex-runtime.json").is_file() {
        return Some(clean_path_for_display(root));
    }
    if bin_dir.starts_with(managed_runtimes_root()) {
        return Some(clean_path_for_display(root));
    }
    if let Some(app_rt) = app_bundle_runtime_root() {
        if bin_dir.starts_with(&app_rt) {
            return Some(app_rt);
        }
    }
    if let Some(dev_rt) = dev_bundled_runtime_root() {
        if bin_dir.starts_with(&dev_rt) {
            return Some(dev_rt);
        }
    }
    None
}

/// Builds a clean cross-platform PATH for child TeX processes.
/// When running against a bundled/relocatable runtime, deliberately EXCLUDES host TeX installations
/// (MacTeX, MiKTeX, host TeX Live) so they can NEVER interfere or mask missing bundle pieces!
pub fn build_augmented_path(tex_bin: Option<&Path>) -> String {
    let reloc_root = tex_bin.and_then(relocatable_root_for_bin);
    let mut paths: Vec<PathBuf> = Vec::new();
    let push_unique = |list: &mut Vec<PathBuf>, p: PathBuf| {
        if !p.as_os_str().is_empty() && !list.iter().any(|existing| existing == &p) {
            list.push(p);
        }
    };

    if let Some(dir) = tex_bin {
        push_unique(&mut paths, clean_path_for_display(dir));
    }

    if let Some(ref root) = reloc_root {
        #[cfg(windows)]
        {
            // TeX Live Windows ships portable Strawberry Perl & Ghostscript inside tlpkg/
            let tlperl_bin = root.join("tlpkg").join("tlperl").join("bin");
            if tlperl_bin.is_dir() {
                push_unique(&mut paths, tlperl_bin);
            }
            let tlgs_bin = root.join("tlpkg").join("tlgs").join("bin");
            if tlgs_bin.is_dir() {
                push_unique(&mut paths, tlgs_bin);
            }
            let windir = env::var("SystemRoot")
                .or_else(|_| env::var("WINDIR"))
                .unwrap_or_else(|_| r"C:\Windows".to_string());
            let win_path = PathBuf::from(&windir);
            push_unique(&mut paths, win_path.join("System32"));
            push_unique(&mut paths, win_path);
        }
        #[cfg(not(windows))]
        {
            let _ = root;
            for base in ["/usr/bin", "/bin", "/usr/sbin", "/sbin"] {
                push_unique(&mut paths, PathBuf::from(base));
            }
        }
        return env::join_paths(&paths)
            .map(|os| os.to_string_lossy().to_string())
            .unwrap_or_default();
    }

    #[cfg(not(windows))]
    {
        for extra in [
            "/Library/TeX/texbin",
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/usr/bin",
            "/bin",
        ] {
            push_unique(&mut paths, PathBuf::from(extra));
        }
    }

    if let Ok(existing) = env::var("PATH") {
        for part in env::split_paths(&existing) {
            push_unique(&mut paths, part);
        }
    }

    env::join_paths(&paths)
        .map(|os| os.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn relocatable_env_pairs(bin_dir: &Path) -> Vec<(String, String)> {
    let mut vars = vec![("PATH".to_string(), build_augmented_path(Some(bin_dir)))];
    if let Some(reloc_root) = relocatable_root_for_bin(bin_dir) {
        let user_root = app_support_root();
        let texmf_var = user_root.join("texmf-var");
        let texmf_config = user_root.join("texmf-config");
        let texmf_home = user_root.join("texmf-home");
        let _ = fs::create_dir_all(&texmf_var);
        let _ = fs::create_dir_all(&texmf_config);
        let _ = fs::create_dir_all(&texmf_home);

        vars.push(("TEXMFROOT".into(), to_tex_path_string(&reloc_root)));
        vars.push((
            "TEXMFDIST".into(),
            to_tex_path_string(&reloc_root.join("texmf-dist")),
        ));
        vars.push((
            "TEXMFLOCAL".into(),
            to_tex_path_string(&reloc_root.join("texmf-local")),
        ));
        vars.push((
            "TEXMFSYSVAR".into(),
            to_tex_path_string(&reloc_root.join("texmf-var")),
        ));
        vars.push((
            "TEXMFSYSCONFIG".into(),
            to_tex_path_string(&reloc_root.join("texmf-config")),
        ));
        // Writable user caches so read-only /Applications/MyLaTeX.app or C:\Program Files\MyLaTeX works seamlessly!
        vars.push(("TEXMFVAR".into(), to_tex_path_string(&texmf_var)));
        vars.push(("TEXMFCACHE".into(), to_tex_path_string(&texmf_var)));
        vars.push(("TEXMFCONFIG".into(), to_tex_path_string(&texmf_config)));
        vars.push(("TEXMFHOME".into(), to_tex_path_string(&texmf_home)));

        #[cfg(windows)]
        {
            let windir = env::var("SystemRoot")
                .or_else(|_| env::var("WINDIR"))
                .unwrap_or_else(|_| r"C:\Windows".to_string());
            let mut font_dirs = vec![
                to_tex_path_string(&reloc_root.join("texmf-dist").join("fonts").join("opentype")),
                to_tex_path_string(&reloc_root.join("texmf-dist").join("fonts").join("truetype")),
                to_tex_path_string(&PathBuf::from(&windir).join("Fonts")),
            ];
            if let Some(local_app) = dirs::data_local_dir() {
                let user_fonts = local_app.join("Microsoft").join("Windows").join("Fonts");
                if user_fonts.is_dir() {
                    font_dirs.push(to_tex_path_string(&user_fonts));
                }
            }
            vars.push(("OSFONTDIR".into(), font_dirs.join(";")));
        }

        #[cfg(not(windows))]
        {
            vars.push((
                "OSFONTDIR".into(),
                format!(
                    "{}:{}:/System/Library/Fonts:/Library/Fonts",
                    reloc_root.join("texmf-dist/fonts/opentype").display(),
                    reloc_root.join("texmf-dist/fonts/truetype").display()
                ),
            ));
        }
    }
    vars
}

pub fn apply_relocatable_tex_env(cmd: &mut Command, bin_dir: &Path) {
    hide_console_window(cmd);
    for (k, v) in relocatable_env_pairs(bin_dir) {
        cmd.env(k, v);
    }
}

pub fn apply_relocatable_tex_env_tokio(cmd: &mut tokio::process::Command, bin_dir: &Path) {
    hide_console_window_tokio(cmd);
    for (k, v) in relocatable_env_pairs(bin_dir) {
        cmd.env(k, v);
    }
}

fn inspect_bin_dir(source: String, dir: &Path, is_relocatable: bool, is_active: bool) -> Option<TexRuntimeInfo> {
    let has_latexmk = find_tool_in_dir(dir, "latexmk").is_some();
    let pdflatex_bin = find_tool_in_dir(dir, "pdflatex");
    let xelatex_bin = find_tool_in_dir(dir, "xelatex");
    let lualatex_bin = find_tool_in_dir(dir, "lualatex");

    let has_pdflatex = pdflatex_bin.is_some();
    let has_xelatex = xelatex_bin.is_some();
    let has_lualatex = lualatex_bin.is_some();

    let probe_bin = pdflatex_bin.or(xelatex_bin).or(lualatex_bin)?;

    let mut ver_cmd = Command::new(&probe_bin);
    ver_cmd.arg("--version");
    apply_relocatable_tex_env(&mut ver_cmd, dir);

    let version = ver_cmd
        .output()
        .ok()
        .and_then(|out| {
            String::from_utf8(out.stdout)
                .ok()
                .and_then(|s| s.lines().next().map(|l| l.trim().to_string()))
        })
        .unwrap_or_else(|| "TeX Live".to_string());

    let texlab = detect_texlab_binary();

    Some(TexRuntimeInfo {
        available: true,
        source,
        bin_dir: clean_path_for_display(dir).to_string_lossy().to_string(),
        version,
        is_active,
        is_relocatable,
        has_latexmk,
        has_pdflatex,
        has_xelatex,
        has_lualatex,
        has_synctex: find_tool_in_dir(dir, "synctex").is_some(),
        has_biber: find_tool_in_dir(dir, "biber").is_some(),
        has_bibtex: find_tool_in_dir(dir, "bibtex").is_some(),
        has_texcount: find_tool_in_dir(dir, "texcount").is_some(),
        has_chktex: find_tool_in_dir(dir, "chktex").is_some(),
        has_tlmgr: find_tool_in_dir(dir, "tlmgr").is_some(),
        has_texlab: texlab.is_some(),
        texlab_path: texlab.map(|p| clean_path_for_display(&p).to_string_lossy().to_string()),
        tlpdb_indexed_files: package_resolver::index_entry_count(),
    })
}

pub fn detect_tex_runtime() -> TexRuntimeInfo {
    for (source, dir, is_reloc) in candidate_tex_bin_dirs() {
        if let Some(info) = inspect_bin_dir(source, &dir, is_reloc, true) {
            return info;
        }
    }

    let texlab = detect_texlab_binary();
    TexRuntimeInfo {
        available: false,
        source: "Not Found".to_string(),
        bin_dir: String::new(),
        version: "未检测到 TeX 运行时".to_string(),
        is_active: false,
        is_relocatable: false,
        has_latexmk: false,
        has_pdflatex: false,
        has_xelatex: false,
        has_lualatex: false,
        has_synctex: false,
        has_biber: false,
        has_bibtex: false,
        has_texcount: false,
        has_chktex: false,
        has_tlmgr: false,
        has_texlab: texlab.is_some(),
        texlab_path: texlab.map(|p| clean_path_for_display(&p).to_string_lossy().to_string()),
        tlpdb_indexed_files: package_resolver::index_entry_count(),
    }
}

/// Lists all deduplicated TeX runtimes available on this machine (App Embedded + Managed + System).
pub fn list_tex_runtimes() -> Vec<TexRuntimeInfo> {
    let active = detect_tex_runtime();
    let active_canon = fs::canonicalize(&active.bin_dir)
        .map(|p| clean_path_for_display(&p))
        .ok();

    let mut out = Vec::new();
    let mut seen_paths = std::collections::HashSet::new();

    for (source, dir, is_reloc) in candidate_tex_bin_dirs() {
        if !dir.is_dir() {
            continue;
        }
        let canon = fs::canonicalize(&dir)
            .map(|p| clean_path_for_display(&p))
            .unwrap_or_else(|_| clean_path_for_display(&dir));
        if !seen_paths.insert(canon.clone()) {
            continue;
        }
        let is_active = active_canon.as_ref().map(|a| a == &canon).unwrap_or(false)
            || active.bin_dir == clean_path_for_display(&dir).to_string_lossy();
        if let Some(info) = inspect_bin_dir(source, &dir, is_reloc, is_active) {
            out.push(info);
        }
    }

    out
}

fn extract_tar_gz_cross_platform(archive_path: &Path, target: &Path) -> Result<(), String> {
    // On Unix prefer system `tar` so symlinks & executable bits inside TeX Live remain 100% faithful;
    // on Windows unpack natively in Rust via flate2 + tar (no dependency on host tar.exe quirks).
    #[cfg(not(windows))]
    {
        let status = Command::new("tar")
            .args([
                "-xzf",
                &archive_path.to_string_lossy(),
                "-C",
                &target.to_string_lossy(),
                "--strip-components=1",
            ])
            .status()
            .map_err(|e| format!("解压离线包失败: {}", e))?;
        if !status.success() {
            return Err("tar 解压离线 TeX 包失败，请确认压缩包完整有效".to_string());
        }
        return Ok(());
    }

    #[cfg(windows)]
    {
        let file = fs::File::open(archive_path).map_err(|e| format!("打开离线包失败: {}", e))?;
        let gz = GzDecoder::new(file);
        let mut ar = Archive::new(gz);
        for entry_res in ar.entries().map_err(|e| format!("读取 tar 归档失败: {}", e))? {
            let mut entry = entry_res.map_err(|e| format!("读取 tar 条目失败: {}", e))?;
            let path = entry.path().map_err(|e| format!("解析条目路径失败: {}", e))?.into_owned();
            let mut comps = path.components();
            let _ = comps.next(); // strip top-level wrapper folder
            let stripped: PathBuf = comps.collect();
            if stripped.as_os_str().is_empty() {
                continue;
            }
            let out_path = target.join(&stripped);
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
            }
            entry
                .unpack(&out_path)
                .map_err(|e| format!("解压 {} 失败: {}", stripped.display(), e))?;
        }
        Ok(())
    }
}

fn extract_zip_texpack(archive_path: &Path, target: &Path) -> Result<(), String> {
    let file = fs::File::open(archive_path).map_err(|e| format!("打开 ZIP 离线包失败: {}", e))?;
    let mut zip = ZipArchive::new(file).map_err(|e| format!("无效的 ZIP 离线包: {}", e))?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| format!("读取 ZIP 条目失败: {}", e))?;
        let raw_name = entry.name().replace('\\', "/");
        let stripped = raw_name
            .split_once('/')
            .map(|(_, rest)| rest)
            .unwrap_or(&raw_name);
        if stripped.is_empty() {
            continue;
        }
        let out_path = target.join(stripped);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| format!("创建目录失败: {}", e))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
            }
            let mut out = fs::File::create(&out_path).map_err(|e| format!("创建文件失败: {}", e))?;
            std::io::copy(&mut entry, &mut out).map_err(|e| format!("写入文件失败: {}", e))?;
        }
    }
    Ok(())
}

/// Imports a relocatable `.texpack.tar.gz` / `.tar.gz` / `.tgz` / `.zip` offline TeX runtime archive
/// into `<app_support>/runtimes/` and activates it.
pub fn import_texpack_archive(archive_path: &str) -> Result<TexRuntimeInfo, String> {
    let src = Path::new(archive_path);
    if !src.is_file() {
        return Err(format!("离线包文件不存在: {}", archive_path));
    }

    let runtimes_dir = managed_runtimes_root();
    fs::create_dir_all(&runtimes_dir).map_err(|e| format!("创建运行时目录失败: {}", e))?;

    let stem = src
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("offline-tex")
        .trim_end_matches(".tar.gz")
        .trim_end_matches(".tgz")
        .trim_end_matches(".zip")
        .trim_end_matches(".texpack");

    let target = runtimes_dir.join(stem);
    if target.exists() {
        let _ = fs::remove_dir_all(&target);
    }
    fs::create_dir_all(&target).map_err(|e| format!("创建解压目录失败: {}", e))?;

    let lower = archive_path.to_lowercase();
    let extract_res = if lower.ends_with(".zip") {
        extract_zip_texpack(src, &target)
    } else {
        extract_tar_gz_cross_platform(src, &target)
    };

    if let Err(err) = extract_res {
        let _ = fs::remove_dir_all(&target);
        return Err(err);
    }

    let found_bin = find_arch_bin_under(&target).ok_or_else(|| {
        let _ = fs::remove_dir_all(&target);
        "离线包内未找到有效的 TeX bin/<arch> 可执行目录".to_string()
    })?;

    set_active_tex_bin(Some(found_bin.to_string_lossy().to_string()))
}

/// Inspects a main `.tex` file and recommends the best engine (matching & surpassing Overleaf).
pub fn detect_recommended_engine(tex_source: &str) -> (CompilerEngine, Option<String>) {
    if let Some(caps) = MAGIC_PROGRAM_RE.captures(tex_source) {
        let prog = caps[1].to_lowercase();
        if prog.contains("xelatex") {
            return (
                CompilerEngine::XeLatex,
                Some("检测到文档头部的 % !TEX program = xelatex 指令".to_string()),
            );
        }
        if prog.contains("lualatex") {
            return (
                CompilerEngine::LuaLatex,
                Some("检测到文档头部的 % !TEX program = lualatex 指令".to_string()),
            );
        }
        if prog.contains("pdflatex") {
            return (
                CompilerEngine::PdfLatex,
                Some("检测到文档头部的 % !TEX program = pdflatex 指令".to_string()),
            );
        }
    }

    let active: String = tex_source
        .lines()
        .filter(|l| !l.trim_start().starts_with('%'))
        .collect::<Vec<_>>()
        .join("\n");

    if active.contains("luacode") || active.contains("luatexja") {
        return (
            CompilerEngine::LuaLatex,
            Some("检测到 LuaTeX 专属宏包，推荐使用 LuaLaTeX".to_string()),
        );
    }

    if active.contains("ctexart")
        || active.contains("ctexbook")
        || active.contains("ctexrep")
        || active.contains("ctexbeamer")
        || active.contains("{ctex}")
        || active.contains("xeCJK")
        || active.contains("fontspec")
        || active.contains("unicode-math")
    {
        return (
            CompilerEngine::XeLatex,
            Some("检测到中文/字体宏包 (ctex/xeCJK/fontspec)，已自动推荐使用 XeLaTeX".to_string()),
        );
    }

    let has_cjk = active.chars().any(|c| ('\u{4E00}'..='\u{9FFF}').contains(&c));
    if has_cjk && !active.contains("CJKutf8") {
        return (
            CompilerEngine::XeLatex,
            Some("检测到中文正文内容，建议使用 XeLaTeX + ctex 编译".to_string()),
        );
    }

    (CompilerEngine::PdfLatex, None)
}
