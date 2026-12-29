use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};
use walkdir::WalkDir;

use crate::models::{DiffLine, FileDiffResult, HistorySnapshot};
use crate::project::{read_text_file, safe_join, write_text_file};

const TEXT_SNAPSHOT_EXTS: &[&str] = &[
    "tex", "bib", "sty", "cls", "bst", "def", "cfg", "md", "txt", "json", "yaml", "yml",
];
const MAX_SNAPSHOTS: usize = 80;
const MAX_FILE_BYTES: u64 = 1_500_000;

fn history_dir(project_root: &Path) -> PathBuf {
    project_root.join(".mylatex").join("history")
}

fn manifest_path(project_root: &Path) -> PathBuf {
    history_dir(project_root).join("manifest.json")
}

fn collect_project_text_files(project_root: &Path) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for entry in WalkDir::new(project_root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            name != ".git" && name != ".mylatex" && name != "node_modules" && name != "target"
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if !TEXT_SNAPSHOT_EXTS.contains(&ext.as_str()) {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if meta.len() > MAX_FILE_BYTES {
                continue;
            }
        }
        if let Ok(content) = fs::read_to_string(path) {
            let rel = path
                .strip_prefix(project_root)
                .unwrap_or(path)
                .to_string_lossy()
                .replace('\\', "/");
            map.insert(rel, content);
        }
    }
    map
}

fn hash_snapshot_files(files: &BTreeMap<String, String>) -> String {
    let mut hasher = Sha256::new();
    for (k, v) in files {
        hasher.update(k.as_bytes());
        hasher.update([0u8]);
        hasher.update(v.as_bytes());
        hasher.update([0u8]);
    }
    format!("{:x}", hasher.finalize())
}

fn read_manifest(project_root: &Path) -> Vec<HistorySnapshot> {
    let path = manifest_path(project_root);
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<HistorySnapshot>>(&raw).unwrap_or_default()
}

fn write_manifest(project_root: &Path, items: &[HistorySnapshot]) -> Result<(), String> {
    let dir = history_dir(project_root);
    fs::create_dir_all(&dir).map_err(|e| format!("创建历史目录失败: {}", e))?;
    let json =
        serde_json::to_string_pretty(items).map_err(|e| format!("序列化历史清单失败: {}", e))?;
    fs::write(manifest_path(project_root), json).map_err(|e| format!("写入历史清单失败: {}", e))
}

fn load_snapshot_files(project_root: &Path, snapshot_id: &str) -> Result<BTreeMap<String, String>, String> {
    let snap_file = history_dir(project_root)
        .join("snapshots")
        .join(format!("{}.json", snapshot_id));
    let raw = fs::read_to_string(&snap_file)
        .map_err(|e| format!("读取快照 `{}` 失败: {}", snapshot_id, e))?;
    serde_json::from_str::<BTreeMap<String, String>>(&raw)
        .map_err(|e| format!("解析快照内容失败: {}", e))
}

pub fn list_snapshots(project_root: &str) -> Result<Vec<HistorySnapshot>, String> {
    let root = Path::new(project_root);
    if !root.is_dir() {
        return Err(format!("项目目录不存在: {}", project_root));
    }
    let mut items = read_manifest(root);
    items.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms));
    Ok(items)
}

/// Creates a deduplicated snapshot in `<project>/.mylatex/history/`.
/// If `label` is `None` and the project content matches the latest snapshot hash, reuses the latest snapshot.
pub fn create_snapshot(
    project_root: &str,
    label: Option<String>,
    trigger: &str,
) -> Result<HistorySnapshot, String> {
    let root = Path::new(project_root);
    if !root.is_dir() {
        return Err(format!("项目目录不存在: {}", project_root));
    }

    let files = collect_project_text_files(root);
    let content_hash = hash_snapshot_files(&files);
    let clean_label = label.and_then(|s| {
        let t = s.trim().to_string();
        if t.is_empty() { None } else { Some(t) }
    });

    let mut manifest = read_manifest(root);
    manifest.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms));

    // Skip creating redundant auto-snapshots when nothing changed
    if clean_label.is_none() {
        if let Some(latest) = manifest.first() {
            if latest.content_hash == content_hash {
                return Ok(latest.clone());
            }
        }
    }

    // Determine which files changed compared to the previous snapshot
    let changed_files: Vec<String> = if let Some(prev_meta) = manifest.first() {
        let prev_files = load_snapshot_files(root, &prev_meta.id).unwrap_or_default();
        let mut all_keys: HashSet<&String> = HashSet::new();
        for k in files.keys() {
            all_keys.insert(k);
        }
        for k in prev_files.keys() {
            all_keys.insert(k);
        }
        let mut diffs: Vec<String> = all_keys
            .into_iter()
            .filter(|k| files.get(*k) != prev_files.get(*k))
            .cloned()
            .collect();
        diffs.sort();
        diffs
    } else {
        files.keys().cloned().collect()
    };

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(1);
    let id = format!("snap-{}-{}", now_ms, &content_hash[..8]);

    let snaps_dir = history_dir(root).join("snapshots");
    fs::create_dir_all(&snaps_dir).map_err(|e| format!("创建快照目录失败: {}", e))?;
    let payload = serde_json::to_string(&files).map_err(|e| format!("序列化快照失败: {}", e))?;
    fs::write(snaps_dir.join(format!("{}.json", id)), payload)
        .map_err(|e| format!("写入快照失败: {}", e))?;

    let snap = HistorySnapshot {
        id,
        timestamp_ms: now_ms,
        label: clean_label,
        trigger: trigger.to_string(),
        file_count: files.len(),
        changed_files,
        content_hash,
    };

    manifest.insert(0, snap.clone());

    // Trim oldest unnamed snapshots beyond MAX_SNAPSHOTS
    while manifest.len() > MAX_SNAPSHOTS {
        if let Some(pos) = manifest.iter().rposition(|s| s.label.is_none()) {
            let removed = manifest.remove(pos);
            let _ = fs::remove_file(snaps_dir.join(format!("{}.json", removed.id)));
        } else {
            break;
        }
    }

    write_manifest(root, &manifest)?;
    Ok(snap)
}

/// Computes a clean line-by-line diff (LCS with bounded DP fallback for huge files).
pub fn compute_line_diff(old_text: &str, new_text: &str) -> (Vec<DiffLine>, usize, usize) {
    let a: Vec<&str> = old_text.lines().collect();
    let b: Vec<&str> = new_text.lines().collect();

    // Trim identical prefix & suffix for speed
    let mut prefix = 0usize;
    while prefix < a.len() && prefix < b.len() && a[prefix] == b[prefix] {
        prefix += 1;
    }
    let mut suffix = 0usize;
    while suffix < (a.len() - prefix)
        && suffix < (b.len() - prefix)
        && a[a.len() - 1 - suffix] == b[b.len() - 1 - suffix]
    {
        suffix += 1;
    }

    let mut lines: Vec<DiffLine> = Vec::new();
    let mut added = 0usize;
    let mut removed = 0usize;

    for i in 0..prefix {
        lines.push(DiffLine {
            kind: "context".to_string(),
            old_line: Some((i + 1) as u32),
            new_line: Some((i + 1) as u32),
            text: a[i].to_string(),
        });
    }

    let a_mid = &a[prefix..a.len() - suffix];
    let b_mid = &b[prefix..b.len() - suffix];

    if a_mid.len() * b_mid.len() <= 2_500_000 {
        let m = a_mid.len();
        let n = b_mid.len();
        let mut dp = vec![vec![0u32; n + 1]; m + 1];
        for i in (0..m).rev() {
            for j in (0..n).rev() {
                if a_mid[i] == b_mid[j] {
                    dp[i][j] = dp[i + 1][j + 1] + 1;
                } else {
                    dp[i][j] = dp[i + 1][j].max(dp[i][j + 1]);
                }
            }
        }
        let mut i = 0usize;
        let mut j = 0usize;
        while i < m && j < n {
            if a_mid[i] == b_mid[j] {
                lines.push(DiffLine {
                    kind: "context".to_string(),
                    old_line: Some((prefix + i + 1) as u32),
                    new_line: Some((prefix + j + 1) as u32),
                    text: a_mid[i].to_string(),
                });
                i += 1;
                j += 1;
            } else if dp[i + 1][j] >= dp[i][j + 1] {
                lines.push(DiffLine {
                    kind: "removed".to_string(),
                    old_line: Some((prefix + i + 1) as u32),
                    new_line: None,
                    text: a_mid[i].to_string(),
                });
                removed += 1;
                i += 1;
            } else {
                lines.push(DiffLine {
                    kind: "added".to_string(),
                    old_line: None,
                    new_line: Some((prefix + j + 1) as u32),
                    text: b_mid[j].to_string(),
                });
                added += 1;
                j += 1;
            }
        }
        while i < m {
            lines.push(DiffLine {
                kind: "removed".to_string(),
                old_line: Some((prefix + i + 1) as u32),
                new_line: None,
                text: a_mid[i].to_string(),
            });
            removed += 1;
            i += 1;
        }
        while j < n {
            lines.push(DiffLine {
                kind: "added".to_string(),
                old_line: None,
                new_line: Some((prefix + j + 1) as u32),
                text: b_mid[j].to_string(),
            });
            added += 1;
            j += 1;
        }
    } else {
        for (i, line) in a_mid.iter().enumerate() {
            lines.push(DiffLine {
                kind: "removed".to_string(),
                old_line: Some((prefix + i + 1) as u32),
                new_line: None,
                text: (*line).to_string(),
            });
            removed += 1;
        }
        for (j, line) in b_mid.iter().enumerate() {
            lines.push(DiffLine {
                kind: "added".to_string(),
                old_line: None,
                new_line: Some((prefix + j + 1) as u32),
                text: (*line).to_string(),
            });
            added += 1;
        }
    }

    for k in 0..suffix {
        let old_idx = a.len() - suffix + k;
        let new_idx = b.len() - suffix + k;
        lines.push(DiffLine {
            kind: "context".to_string(),
            old_line: Some((old_idx + 1) as u32),
            new_line: Some((new_idx + 1) as u32),
            text: a[old_idx].to_string(),
        });
    }

    (lines, added, removed)
}

/// Diffs a snapshot against the current working tree for a specific file (or all changed files).
pub fn diff_snapshot(
    project_root: &str,
    snapshot_id: &str,
    rel_file: Option<String>,
) -> Result<Vec<FileDiffResult>, String> {
    let root = Path::new(project_root);
    let snap_files = load_snapshot_files(root, snapshot_id)?;
    let current_files = collect_project_text_files(root);

    let targets: Vec<String> = if let Some(f) = rel_file {
        vec![f]
    } else {
        let mut keys: Vec<String> = snap_files
            .keys()
            .chain(current_files.keys())
            .cloned()
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        keys.sort();
        keys
    };

    let mut out = Vec::new();
    for file in targets {
        let old_text = snap_files.get(&file).map(|s| s.as_str()).unwrap_or("");
        let new_text = current_files
            .get(&file)
            .map(|s| s.as_str())
            .or_else(|| None)
            .unwrap_or("");
        let (lines, added_count, removed_count) = compute_line_diff(old_text, new_text);
        if added_count > 0 || removed_count > 0 || out.is_empty() {
            out.push(FileDiffResult {
                file,
                added_count,
                removed_count,
                lines,
            });
        }
    }

    Ok(out)
}

/// Restores either one file or the entire snapshot safely (automatically saves a pre-restore backup first!).
pub fn restore_snapshot(
    project_root: &str,
    snapshot_id: &str,
    rel_file: Option<String>,
) -> Result<Vec<String>, String> {
    let root = Path::new(project_root);
    let snap_files = load_snapshot_files(root, snapshot_id)?;

    // Always create a safety backup snapshot before modifying working files
    let _ = create_snapshot(
        project_root,
        Some("回滚前自动备份".to_string()),
        "pre-restore",
    );

    let mut restored = Vec::new();
    if let Some(target_rel) = rel_file {
        let content = snap_files
            .get(&target_rel)
            .ok_or_else(|| format!("该快照中不存在文件: {}", target_rel))?;
        let _ = safe_join(root, &target_rel)?;
        write_text_file(project_root, &target_rel, content)?;
        restored.push(target_rel);
    } else {
        for (rel, content) in &snap_files {
            if safe_join(root, rel).is_ok() {
                let current = read_text_file(project_root, rel).unwrap_or_default();
                if &current != content {
                    write_text_file(project_root, rel, content)?;
                    restored.push(rel.clone());
                }
            }
        }
    }

    Ok(restored)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_diff_and_restore_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_string_lossy().to_string();
        write_text_file(&dir, "main.tex", "\\section{V1}\nHello\n").unwrap();

        let s1 = create_snapshot(&dir, Some("v1".to_string()), "manual").unwrap();
        write_text_file(&dir, "main.tex", "\\section{V2}\nHello\nWorld\n").unwrap();

        let diffs = diff_snapshot(&dir, &s1.id, Some("main.tex".to_string())).unwrap();
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].added_count, 2);
        assert_eq!(diffs[0].removed_count, 1);

        let restored = restore_snapshot(&dir, &s1.id, Some("main.tex".to_string())).unwrap();
        assert_eq!(restored, vec!["main.tex".to_string()]);
        assert_eq!(read_text_file(&dir, "main.tex").unwrap(), "\\section{V1}\nHello\n");
    }
}
