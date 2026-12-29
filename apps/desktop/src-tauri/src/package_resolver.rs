use std::collections::HashMap;
use std::io::Read;
use std::path::Path;
use std::process::Command;

use flate2::read::GzDecoder;
use once_cell::sync::Lazy;

use crate::models::PackageLookupResult;
use crate::tex_runtime::{apply_relocatable_tex_env, detect_tex_runtime, find_tool_in_dir};

static EMBEDDED_TLPDB_GZ: &[u8] = include_bytes!("../resources/tlpdb-index.tsv.gz");

/// Embedded offline TeX Live 2026 package index (23,900+ files -> 4,770+ CTAN packages).
static TLPDB_INDEX: Lazy<HashMap<String, (String, String)>> = Lazy::new(|| {
    let mut decoder = GzDecoder::new(EMBEDDED_TLPDB_GZ);
    let mut text = String::new();
    let _ = decoder.read_to_string(&mut text);

    let mut map = HashMap::with_capacity(26000);
    for line in text.lines() {
        let mut parts = line.splitn(3, '\t');
        if let (Some(file), Some(pkg)) = (parts.next(), parts.next()) {
            let desc = parts.next().unwrap_or("").to_string();
            map.insert(file.to_string(), (pkg.to_string(), desc));
        }
    }
    map
});

pub fn index_entry_count() -> usize {
    TLPDB_INDEX.len()
}

/// Resolves a missing filename (e.g. `siunitx.sty`, `IEEEtran.cls`, `gbt7714.bst`)
/// or bare package name into its exact TeX Live package & description completely offline.
pub fn lookup_package_for_file(query: &str) -> Option<PackageLookupResult> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return None;
    }

    let candidates = if trimmed.contains('.') {
        vec![trimmed.to_string()]
    } else {
        vec![
            format!("{}.sty", trimmed),
            format!("{}.cls", trimmed),
            format!("{}.bst", trimmed),
            format!("{}.tex", trimmed),
        ]
    };

    for cand in candidates {
        if let Some((pkg, desc)) = TLPDB_INDEX.get(&cand) {
            return Some(PackageLookupResult {
                filename: cand,
                package_name: pkg.clone(),
                description: desc.clone(),
            });
        }
        // Fallback case-insensitive search if exact case misses
        let lower = cand.to_lowercase();
        if let Some((orig_file, (pkg, desc))) =
            TLPDB_INDEX.iter().find(|(k, _)| k.to_lowercase() == lower)
        {
            return Some(PackageLookupResult {
                filename: orig_file.clone(),
                package_name: pkg.clone(),
                description: desc.clone(),
            });
        }
    }

    None
}

/// Installs a TeX Live package via the active runtime's `tlmgr` (when online or using local repo).
pub fn install_package_via_tlmgr(package_name: &str) -> Result<String, String> {
    // Validate safe package identifier
    if package_name.is_empty()
        || !package_name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err(format!("非法宏包名称: {}", package_name));
    }

    let rt = detect_tex_runtime();
    if !rt.available {
        return Err("未检测到可用的 TeX 运行时".to_string());
    }
    let bin_dir = Path::new(&rt.bin_dir);
    let Some(tlmgr) = find_tool_in_dir(bin_dir, "tlmgr") else {
        return Err(format!("当前 TeX 运行时未包含 tlmgr: {}", rt.bin_dir));
    };

    let mut cmd = Command::new(&tlmgr);
    cmd.args(["install", package_name]);
    apply_relocatable_tex_env(&mut cmd, bin_dir);
    let out = cmd
        .output()
        .map_err(|e| format!("启动 tlmgr 失败: {}", e))?;

    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).to_string();

    if out.status.success() {
        Ok(format!(
            "宏包 `{}` 安装完成。\n{}",
            package_name,
            stdout.trim()
        ))
    } else {
        Err(format!(
            "tlmgr 安装 `{}` 失败（若为离线环境请导入完整 .texpack 离线包，或在联网终端执行 tlmgr install {}）：\n{}{}",
            package_name, package_name, stdout, stderr
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_tlpdb_index_resolves_common_academic_packages() {
        assert!(index_entry_count() > 15000);
        let si = lookup_package_for_file("siunitx.sty").expect("siunitx.sty should resolve");
        assert_eq!(si.package_name, "siunitx");

        let ieee = lookup_package_for_file("IEEEtran.cls").expect("IEEEtran.cls should resolve");
        assert_eq!(ieee.package_name.to_lowercase(), "ieeetran");

        let ctex = lookup_package_for_file("ctexart.cls").expect("ctexart.cls should resolve");
        assert_eq!(ctex.package_name, "ctex");
    }
}
