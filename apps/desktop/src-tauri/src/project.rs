use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;

use once_cell::sync::Lazy;
use regex::Regex;
use tempfile::NamedTempFile;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::models::{
    BibItem, DiagnosticItem, DiagnosticSeverity, FileNode, LabelItem, OutlineItem, ProjectIndex,
    ProjectInfo, SearchMatch, WordCountResult,
};
use crate::templates;
use crate::tex_runtime::{
    apply_relocatable_tex_env, detect_recommended_engine, detect_tex_runtime, find_tool_in_dir,
};

static SECTION_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"\\(part|chapter|section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{([^{}]+)\}")
        .unwrap()
});
static LABEL_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\\label\{([^{}\s]+)\}").unwrap());
static FILE_REF_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"\\(?:includegraphics(?:\[[^\]]*\])?|input|include)\{([^{}]+)\}").unwrap()
});
static BIB_ENTRY_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)^\s*@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,").unwrap());
static BIB_FIELD_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"(?i)^\s*(title|author|year)\s*=\s*[\{"']?(.+?)[\}"']?,?\s*$"#).unwrap());

const IGNORED_DIRS: &[&str] = &[".git", ".mylatex", "node_modules", "target", "__MACOSX"];
const IGNORED_EXTS: &[&str] = &[
    "aux",
    "fls",
    "fdb_latexmk",
    "synctex",
    "toc",
    "out",
    "nav",
    "snm",
    "vrb",
    "blg",
    "bcf",
    "run.xml",
];

/// Validates that `rel_path` resolves strictly inside `project_root` (prevents path traversal).
pub fn safe_join(project_root: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let cleaned = Path::new(rel_path);
    for comp in cleaned.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("非法文件路径: {}", rel_path));
            }
            _ => {}
        }
    }
    Ok(project_root.join(cleaned))
}

fn should_skip_entry(name: &str, is_dir: bool) -> bool {
    if name == ".DS_Store" || name == "Thumbs.db" {
        return true;
    }
    if is_dir {
        return IGNORED_DIRS.contains(&name);
    }
    if name.ends_with(".synctex.gz") || name.ends_with(".run.xml") {
        return true;
    }
    if let Some(ext) = Path::new(name).extension().and_then(|e| e.to_str()) {
        if IGNORED_EXTS.contains(&ext.to_lowercase().as_str()) {
            return true;
        }
    }
    false
}

fn scan_dir(root: &Path, current: &Path) -> Vec<FileNode> {
    let mut dirs_vec = Vec::new();
    let mut files_vec = Vec::new();

    if let Ok(entries) = fs::read_dir(current) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let is_dir = meta.is_dir();
            if should_skip_entry(&name, is_dir) {
                continue;
            }
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");

            if is_dir {
                let children = scan_dir(root, &path);
                dirs_vec.push(FileNode {
                    name,
                    path: rel,
                    is_dir: true,
                    size: 0,
                    extension: None,
                    children: Some(children),
                });
            } else {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_lowercase());
                files_vec.push(FileNode {
                    name,
                    path: rel,
                    is_dir: false,
                    size: meta.len(),
                    extension: ext,
                    children: None,
                });
            }
        }
    }

    dirs_vec.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files_vec.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs_vec.extend(files_vec);
    dirs_vec
}

pub fn detect_main_tex(project_root: &Path) -> Option<String> {
    let mut candidates: Vec<(i32, String)> = Vec::new();

    for entry in WalkDir::new(project_root)
        .max_depth(3)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !IGNORED_DIRS.contains(&name.as_ref())
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("tex") {
            continue;
        }
        let rel = path
            .strip_prefix(project_root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        let content = fs::read_to_string(path).unwrap_or_default();
        let has_docclass = content.contains("\\documentclass");
        let depth = rel.matches('/').count() as i32;

        let mut score = 0;
        if has_docclass {
            score += 100;
        }
        if depth == 0 {
            score += 30;
        } else {
            score -= depth * 10;
        }
        let lower = rel.to_lowercase();
        if lower == "main.tex" {
            score += 50;
        } else if lower == "paper.tex" || lower == "thesis.tex" || lower == "document.tex" {
            score += 20;
        }
        candidates.push((score, rel));
    }

    candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    candidates.into_iter().next().map(|(_, p)| p)
}

pub fn open_project(root_path: &str) -> Result<ProjectInfo, String> {
    let root = PathBuf::from(root_path);
    if !root.is_dir() {
        return Err(format!("项目路径不是有效文件夹: {}", root_path));
    }

    let name = root
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled")
        .to_string();

    let files = scan_dir(&root, &root);
    let main_file = detect_main_tex(&root);
    let main_content = main_file
        .as_ref()
        .and_then(|m| fs::read_to_string(root.join(m)).ok())
        .unwrap_or_default();

    let (recommended_engine, recommended_reason) = detect_recommended_engine(&main_content);

    Ok(ProjectInfo {
        root_path: root.to_string_lossy().to_string(),
        name,
        main_file,
        recommended_engine,
        recommended_reason,
        files,
    })
}

pub fn read_text_file(project_root: &str, rel_path: &str) -> Result<String, String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    fs::read_to_string(&target).map_err(|e| format!("读取文件失败 ({}): {}", rel_path, e))
}

/// Atomic file write prevents half-written `.tex` files on crash or power loss.
pub fn write_text_file(project_root: &str, rel_path: &str, content: &str) -> Result<(), String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        let mut tmp = NamedTempFile::new_in(parent).map_err(|e| format!("创建临时文件失败: {}", e))?;
        tmp.write_all(content.as_bytes())
            .map_err(|e| format!("写入文件失败: {}", e))?;
        tmp.flush().map_err(|e| format!("刷新文件缓冲失败: {}", e))?;
        tmp.persist(&target)
            .map_err(|e| format!("原子保存失败: {}", e))?;
        Ok(())
    } else {
        fs::write(&target, content).map_err(|e| format!("写入文件失败: {}", e))
    }
}

/// Saves raw binary data (e.g., pasted clipboard screenshots) atomically inside the project.
pub fn save_project_binary_file(
    project_root: &str,
    rel_path: &str,
    bytes: &[u8],
) -> Result<(), String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        let mut tmp = NamedTempFile::new_in(parent).map_err(|e| format!("创建临时文件失败: {}", e))?;
        tmp.write_all(bytes)
            .map_err(|e| format!("写入图片失败: {}", e))?;
        tmp.flush().map_err(|e| format!("刷新缓冲失败: {}", e))?;
        tmp.persist(&target)
            .map_err(|e| format!("保存图片失败: {}", e))?;
        Ok(())
    } else {
        fs::write(&target, bytes).map_err(|e| format!("写入图片失败: {}", e))
    }
}

/// Checks `\includegraphics` / `\input` / `\include` paths for macOS-vs-Overleaf(Linux)
/// filename case mismatches so projects stay 100% Overleaf-compatible!
pub fn check_overleaf_case_compat(project_root: &Path) -> Vec<DiagnosticItem> {
    let mut exact_paths = std::collections::HashSet::new();
    let mut lower_to_exact: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    let mut tex_files = Vec::new();

    for entry in WalkDir::new(project_root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !IGNORED_DIRS.contains(&name.as_ref())
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let rel = path
            .strip_prefix(project_root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");
        exact_paths.insert(rel.clone());
        lower_to_exact.insert(rel.to_lowercase(), rel.clone());
        if rel.ends_with(".tex") {
            tex_files.push((rel, path.to_path_buf()));
        }
    }

    let mut warnings = Vec::new();
    for (rel_tex, abs_tex) in tex_files {
        let Ok(content) = fs::read_to_string(&abs_tex) else {
            continue;
        };
        for (idx, line) in content.lines().enumerate() {
            let code = line.split('%').next().unwrap_or("");
            for caps in FILE_REF_RE.captures_iter(code) {
                let raw_ref = caps[1].trim().trim_start_matches("./");
                if raw_ref.is_empty() || raw_ref.contains('\\') {
                    continue;
                }
                let candidates: Vec<String> = if raw_ref.contains('.') {
                    vec![raw_ref.to_string()]
                } else {
                    vec![
                        format!("{}.tex", raw_ref),
                        format!("{}.png", raw_ref),
                        format!("{}.jpg", raw_ref),
                        format!("{}.jpeg", raw_ref),
                        format!("{}.pdf", raw_ref),
                        format!("{}.eps", raw_ref),
                    ]
                };

                // Skip if any candidate exists with exact case
                if candidates.iter().any(|c| exact_paths.contains(c)) {
                    continue;
                }
                // Flag if a candidate exists ONLY under different letter case!
                for cand in candidates {
                    if let Some(actual) = lower_to_exact.get(&cand.to_lowercase()) {
                        if actual != &cand {
                            warnings.push(DiagnosticItem {
                                id: format!("compat-case-{}", warnings.len() + 1),
                                severity: DiagnosticSeverity::Warning,
                                file: Some(rel_tex.clone()),
                                line: Some((idx + 1) as u32),
                                message: format!(
                                    "Overleaf 大小写兼容警告：引用 `{}` 与实际文件名 `{}` 大小写不一致",
                                    raw_ref, actual
                                ),
                                raw_excerpt: line.trim().to_string(),
                                hint: Some(format!(
                                    "macOS / Windows 文件系统默认不区分大小写，但 Overleaf (Linux) 严格区分大小写。建议改为 `{}` 以保证上传 Overleaf 100% 编译通过。",
                                    actual
                                )),
                                category: "Overleaf 兼容".to_string(),
                                missing_package: None,
                                quick_fix: Some(crate::models::DiagnosticQuickFix {
                                    label: format!("改为 `{}`", actual),
                                    original: raw_ref.to_string(),
                                    replacement: actual.clone(),
                                }),
                            });
                            break;
                        }
                    }
                }
            }
        }
    }

    warnings
}

pub fn create_file(project_root: &str, rel_path: &str, initial_content: &str) -> Result<(), String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    if target.exists() {
        return Err(format!("文件已存在: {}", rel_path));
    }
    write_text_file(project_root, rel_path, initial_content)
}

pub fn create_dir(project_root: &str, rel_path: &str) -> Result<(), String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    fs::create_dir_all(&target).map_err(|e| format!("创建文件夹失败: {}", e))
}

pub fn rename_path(project_root: &str, old_rel: &str, new_rel: &str) -> Result<(), String> {
    let src = safe_join(Path::new(project_root), old_rel)?;
    let dst = safe_join(Path::new(project_root), new_rel)?;
    if !src.exists() {
        return Err(format!("源文件不存在: {}", old_rel));
    }
    if dst.exists() {
        return Err(format!("目标已存在: {}", new_rel));
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目标目录失败: {}", e))?;
    }
    fs::rename(&src, &dst).map_err(|e| format!("重命名失败: {}", e))
}

pub fn delete_path(project_root: &str, rel_path: &str) -> Result<(), String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    if !target.exists() {
        return Ok(());
    }
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("删除文件夹失败: {}", e))
    } else {
        fs::remove_file(&target).map_err(|e| format!("删除文件失败: {}", e))
    }
}

/// Builds project outline, `\label` list, `.bib` citations, and image asset paths for autocomplete.
pub fn index_project(project_root: &str) -> Result<ProjectIndex, String> {
    let root = Path::new(project_root);
    let mut outline = Vec::new();
    let mut labels = Vec::new();
    let mut citations = Vec::new();
    let mut images = Vec::new();
    let mut tex_files = Vec::new();

    for entry in WalkDir::new(root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !IGNORED_DIRS.contains(&name.as_ref())
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();

        match ext.as_str() {
            "png" | "jpg" | "jpeg" | "pdf" | "eps" | "svg" => {
                images.push(rel);
            }
            "tex" => {
                tex_files.push(rel.clone());
                if let Ok(content) = fs::read_to_string(path) {
                    for (idx, raw_line) in content.lines().enumerate() {
                        let line_num = (idx + 1) as u32;
                        let code_part = raw_line.split('%').next().unwrap_or("");
                        if let Some(caps) = SECTION_RE.captures(code_part) {
                            let cmd = caps[1].to_string();
                            let level = match cmd.as_str() {
                                "part" => 0,
                                "chapter" => 1,
                                "section" => 2,
                                "subsection" => 3,
                                _ => 4,
                            };
                            outline.push(OutlineItem {
                                level,
                                command: cmd,
                                title: caps[2].trim().to_string(),
                                file: rel.clone(),
                                line: line_num,
                            });
                        }
                        for lcaps in LABEL_RE.captures_iter(code_part) {
                            labels.push(LabelItem {
                                label: lcaps[1].to_string(),
                                file: rel.clone(),
                                line: line_num,
                                context: raw_line.trim().chars().take(80).collect(),
                            });
                        }
                    }
                }
            }
            "bib" => {
                if let Ok(content) = fs::read_to_string(path) {
                    let mut current: Option<BibItem> = None;
                    for (idx, raw_line) in content.lines().enumerate() {
                        let line_num = (idx + 1) as u32;
                        if let Some(caps) = BIB_ENTRY_RE.captures(raw_line) {
                            if let Some(prev) = current.take() {
                                citations.push(prev);
                            }
                            current = Some(BibItem {
                                key: caps[2].trim().to_string(),
                                entry_type: caps[1].to_lowercase(),
                                title: String::new(),
                                author: String::new(),
                                year: String::new(),
                                file: rel.clone(),
                                line: line_num,
                            });
                        } else if let Some(ref mut item) = current {
                            if let Some(fcaps) = BIB_FIELD_RE.captures(raw_line) {
                                let field = fcaps[1].to_lowercase();
                                let val = fcaps[2]
                                    .trim()
                                    .trim_matches(|c| c == '{' || c == '}' || c == '"')
                                    .to_string();
                                match field.as_str() {
                                    "title" => item.title = val,
                                    "author" => item.author = val,
                                    "year" => item.year = val,
                                    _ => {}
                                }
                            }
                        }
                    }
                    if let Some(last) = current.take() {
                        citations.push(last);
                    }
                }
            }
            _ => {}
        }
    }

    images.sort();
    tex_files.sort();
    labels.sort_by(|a, b| a.label.cmp(&b.label));
    citations.sort_by(|a, b| a.key.cmp(&b.key));

    Ok(ProjectIndex {
        outline,
        labels,
        citations,
        images,
        tex_files,
    })
}

/// Creates a starter/template workspace using MyLaTeX's 8 built-in offline academic templates.
pub fn create_starter_project(
    template: &str,
    target_dir: Option<String>,
) -> Result<ProjectInfo, String> {
    templates::create_from_template(template, target_dir)
}

/// Imports an Overleaf `.zip` archive into a local folder safely (preventing zip-slip).
pub fn import_overleaf_zip(zip_path: &str, destination_dir: &str) -> Result<ProjectInfo, String> {
    let file = fs::File::open(zip_path).map_err(|e| format!("无法打开压缩包: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("无效的 ZIP 压缩包: {}", e))?;

    let dest = PathBuf::from(destination_dir);
    fs::create_dir_all(&dest).map_err(|e| format!("创建解压目录失败: {}", e))?;

    // Check if all entries share a single top-level wrapper folder
    let mut top_dirs = std::collections::HashSet::new();
    let mut has_root_file = false;
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            let name = entry.name().replace('\\', "/");
            if name.starts_with("__MACOSX/") || name.ends_with(".DS_Store") {
                continue;
            }
            let parts: Vec<&str> = name.split('/').filter(|s| !s.is_empty()).collect();
            if parts.len() == 1 && !entry.is_dir() {
                has_root_file = true;
            } else if !parts.is_empty() {
                top_dirs.insert(parts[0].to_string());
            }
        }
    }
    let strip_prefix = if !has_root_file && top_dirs.len() == 1 {
        top_dirs.into_iter().next()
    } else {
        None
    };

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| format!("读取压缩条目失败: {}", e))?;
        let raw_name = entry.name().replace('\\', "/");
        if raw_name.starts_with("__MACOSX/") || raw_name.ends_with(".DS_Store") {
            continue;
        }
        let rel_str = if let Some(ref prefix) = strip_prefix {
            raw_name
                .strip_prefix(&format!("{}/", prefix))
                .unwrap_or(&raw_name)
                .to_string()
        } else {
            raw_name
        };
        if rel_str.is_empty() {
            continue;
        }

        let out_path = safe_join(&dest, &rel_str)?;
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| format!("创建目录失败: {}", e))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建父目录失败: {}", e))?;
            }
            let mut out_file =
                fs::File::create(&out_path).map_err(|e| format!("创建文件失败: {}", e))?;
            std::io::copy(&mut entry, &mut out_file)
                .map_err(|e| format!("写入解压文件失败: {}", e))?;
        }
    }

    open_project(&dest.to_string_lossy())
}

/// Exports a clean Overleaf-compatible `.zip` excluding `.mylatex/`, `.git/`, and auxiliary artifacts.
pub fn export_overleaf_zip(project_root: &str, output_zip_path: &str) -> Result<usize, String> {
    let root = Path::new(project_root);
    let out_file = fs::File::create(output_zip_path)
        .map_err(|e| format!("无法创建导出压缩包: {}", e))?;
    let out_canonical = fs::canonicalize(output_zip_path).ok();
    let mut zip = ZipWriter::new(out_file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let mut count = 0;
    for entry in WalkDir::new(root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !should_skip_entry(&name, e.file_type().is_dir())
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if let (Some(ref out_c), Ok(entry_c)) = (&out_canonical, fs::canonicalize(path)) {
            if out_c == &entry_c {
                continue;
            }
        }
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        zip.start_file(&rel, options)
            .map_err(|e| format!("写入压缩目录项失败: {}", e))?;
        let mut f = fs::File::open(path).map_err(|e| format!("读取项目文件失败: {}", e))?;
        let mut buf = Vec::new();
        f.read_to_end(&mut buf)
            .map_err(|e| format!("读取字节失败: {}", e))?;
        zip.write_all(&buf)
            .map_err(|e| format!("压缩写入失败: {}", e))?;
        count += 1;
    }

    zip.finish().map_err(|e| format!("完成 ZIP 归档失败: {}", e))?;
    Ok(count)
}

pub fn export_compiled_pdf(pdf_path: &str, output_pdf_path: &str) -> Result<(), String> {
    fs::copy(pdf_path, output_pdf_path)
        .map(|_| ())
        .map_err(|e| format!("导出 PDF 失败: {}", e))
}

pub fn run_texcount(project_root: &str, main_file: &str) -> Result<WordCountResult, String> {
    let runtime = detect_tex_runtime();
    if !runtime.available || !runtime.has_texcount {
        return Err("未找到 texcount 工具".to_string());
    }
    let bin_dir = Path::new(&runtime.bin_dir);
    let bin = find_tool_in_dir(bin_dir, "texcount")
        .ok_or_else(|| "未找到 texcount 可执行文件".to_string())?;
    let mut cmd = Command::new(&bin);
    cmd.args(["-inc", "-utf8", "-chinese", "-sum=1,1,1,0,0,1,1", main_file])
        .current_dir(project_root);
    apply_relocatable_tex_env(&mut cmd, bin_dir);
    let output = cmd
        .output()
        .map_err(|e| format!("运行 texcount 失败: {}", e))?;

    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let parse_num = |prefix: &str| -> u64 {
        raw.lines()
            .find(|l| l.contains(prefix))
            .and_then(|l| l.split(':').nth(1))
            .and_then(|v| v.trim().split_whitespace().next())
            .and_then(|n| n.parse::<u64>().ok())
            .unwrap_or(0)
    };

    Ok(WordCountResult {
        words_text: parse_num("Words in text"),
        words_headers: parse_num("Words in headers"),
        words_captions: parse_num("Words outside text"),
        math_inlines: parse_num("Number of math inlines"),
        math_displays: parse_num("Number of math displayed"),
        raw_output: raw,
    })
}

pub fn search_in_project(
    project_root: &str,
    query: &str,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let root = Path::new(project_root);
    let needle = if case_sensitive {
        trimmed.to_string()
    } else {
        trimmed.to_lowercase()
    };

    let searchable_exts = ["tex", "bib", "sty", "cls", "txt", "md", "bst", "def", "cfg"];
    let mut results = Vec::new();

    for entry in WalkDir::new(root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !should_skip_entry(&name, e.file_type().is_dir())
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if !searchable_exts.contains(&ext.as_str()) {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        if let Ok(content) = fs::read_to_string(path) {
            for (idx, line) in content.lines().enumerate() {
                let haystack = if case_sensitive {
                    line.to_string()
                } else {
                    line.to_lowercase()
                };
                if let Some(byte_pos) = haystack.find(&needle) {
                    let col = haystack[..byte_pos].chars().count() as u32 + 1;
                    results.push(SearchMatch {
                        file: rel.clone(),
                        line: (idx + 1) as u32,
                        column: col,
                        line_text: line.trim().chars().take(160).collect(),
                    });
                    if results.len() >= 300 {
                        return Ok(results);
                    }
                }
            }
        }
    }

    Ok(results)
}
