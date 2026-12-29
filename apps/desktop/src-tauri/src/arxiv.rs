use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use flate2::write::GzEncoder;
use flate2::Compression;
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::compiler::build_dir_for_main;
use crate::project::check_overleaf_case_compat;

static TEX_REF_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"\\(?:input|include|subfile|includegraphics(?:\[[^\]]*\])?|bibliography|addbibresource)\{([^{}]+)\}",
    )
    .unwrap()
});
static DOC_CLASS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\\documentclass(?:\[[^\]]*\])?\{([^{}]+)\}").unwrap());
static USE_PKG_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\\usepackage(?:\[[^\]]*\])?\{([^{}]+)\}").unwrap());

const ARXIV_IGNORED_DIRS: &[&str] = &[".git", ".mylatex", "node_modules", "target", "__MACOSX"];
const ARXIV_IGNORED_EXTS: &[&str] = &[
    "aux",
    "log",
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
    "pdf",
    "zip",
    "gz",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArxivReadinessReport {
    pub main_file: String,
    pub total_files: usize,
    pub referenced_files: Vec<String>,
    pub unused_files: Vec<String>,
    pub total_size_bytes: u64,
    pub bbl_found: bool,
    pub bbl_path: Option<String>,
    pub uses_bibliography: bool,
    pub comment_line_count: usize,
    pub needs_pdfoutput: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArxivExportOptions {
    pub project_root: String,
    pub main_file: String,
    pub output_path: String,
    pub strip_comments: bool,
    pub include_bbl: bool,
    pub inject_pdfoutput: bool,
    pub only_referenced_files: bool,
    pub format: String, // "tar.gz" | "zip"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArxivExportResult {
    pub output_path: String,
    pub file_count: usize,
    pub archive_size_bytes: u64,
    pub included_bbl: bool,
    pub stripped_comment_lines: usize,
    pub pruned_file_count: usize,
}

fn find_compiled_bbl(project_root: &Path, main_file: &str) -> Option<PathBuf> {
    let stem = Path::new(main_file)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("main");
    let outdir = build_dir_for_main(project_root, main_file);
    let cand1 = outdir.join(format!("{}.bbl", stem));
    if cand1.is_file() {
        return Some(cand1);
    }
    let cand2 = project_root.join(format!("{}.bbl", stem));
    if cand2.is_file() {
        return Some(cand2);
    }
    None
}

/// Safely strips LaTeX `%` comments while preserving escaped `\%`, magic `% !TEX`,
/// and structural line-continuation `%` immediately following a token (e.g. `}%`).
pub fn strip_latex_comments(source: &str) -> (String, usize) {
    let mut out_lines = Vec::new();
    let mut stripped_count = 0usize;

    for line in source.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("% !TEX") || trimmed.starts_with("%!TEX") {
            out_lines.push(line.to_string());
            continue;
        }
        if trimmed.starts_with('%') {
            stripped_count += 1;
            continue;
        }

        // Scan for first unescaped `%`
        let bytes = line.as_bytes();
        let mut comment_pos: Option<usize> = None;
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'%' {
                // Count preceding backslashes
                let mut bs = 0;
                let mut k = i;
                while k > 0 && bytes[k - 1] == b'\\' {
                    bs += 1;
                    k -= 1;
                }
                if bs % 2 == 0 {
                    comment_pos = Some(i);
                    break;
                }
            }
            i += 1;
        }

        if let Some(pos) = comment_pos {
            let before = &line[..pos];
            // Preserve bare `%` right after `{`, `}`, `]` to avoid introducing spurious TeX spaces in macros
            let keep_joiner = before.ends_with('{') || before.ends_with('}') || before.ends_with(']');
            let cleaned = if keep_joiner {
                format!("{}%", before)
            } else {
                before.trim_end().to_string()
            };
            if line[pos + 1..].trim().len() > 0 {
                stripped_count += 1;
            }
            out_lines.push(cleaned);
        } else {
            out_lines.push(line.to_string());
        }
    }

    (out_lines.join("\n") + "\n", stripped_count)
}

fn collect_all_project_files(project_root: &Path) -> Vec<(String, PathBuf, u64)> {
    let mut list = Vec::new();
    for entry in WalkDir::new(project_root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() {
                return !ARXIV_IGNORED_DIRS.contains(&name.as_ref());
            }
            if name == ".DS_Store" || name == "Thumbs.db" || name.ends_with(".synctex.gz") {
                return false;
            }
            true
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
        // Exclude compiled main.pdf & auxiliary build junk, keep vector figure PDFs in subdirs (e.g. figures/arch.pdf)
        let rel = path
            .strip_prefix(project_root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");
        if ext == "pdf" && !rel.contains('/') {
            continue;
        }
        if ext != "pdf" && ARXIV_IGNORED_EXTS.contains(&ext.as_str()) {
            continue;
        }
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        list.push((rel, path.to_path_buf(), size));
    }
    list.sort_by(|a, b| a.0.cmp(&b.0));
    list
}

fn trace_referenced_files(
    project_root: &Path,
    main_file: &str,
    all_files: &[(String, PathBuf, u64)],
) -> HashSet<String> {
    let all_set: HashSet<String> = all_files.iter().map(|(r, _, _)| r.clone()).collect();
    let mut visited_tex: HashSet<String> = HashSet::new();
    let mut referenced: HashSet<String> = HashSet::new();
    let mut queue: Vec<String> = vec![main_file.to_string()];

    // Always keep custom local .cls / .sty / .bst files in the project
    for (rel, _, _) in all_files {
        if rel.ends_with(".cls") || rel.ends_with(".sty") || rel.ends_with(".bst") || rel.ends_with(".bbl") {
            referenced.insert(rel.clone());
        }
    }

    while let Some(cur) = queue.pop() {
        referenced.insert(cur.clone());
        if !cur.ends_with(".tex") || !visited_tex.insert(cur.clone()) {
            continue;
        }
        let Ok(content) = fs::read_to_string(project_root.join(&cur)) else {
            continue;
        };
        let mut refs: Vec<String> = Vec::new();
        for caps in TEX_REF_RE.captures_iter(&content) {
            for part in caps[1].split(',') {
                let cleaned = part.trim().trim_start_matches("./");
                if !cleaned.is_empty() {
                    refs.push(cleaned.to_string());
                }
            }
        }
        for caps in DOC_CLASS_RE.captures_iter(&content) {
            refs.push(format!("{}.cls", caps[1].trim()));
        }
        for caps in USE_PKG_RE.captures_iter(&content) {
            for pkg in caps[1].split(',') {
                refs.push(format!("{}.sty", pkg.trim()));
            }
        }

        for r in refs {
            let candidates = if r.contains('.') {
                vec![r.clone()]
            } else {
                vec![
                    format!("{}.tex", r),
                    format!("{}.bib", r),
                    format!("{}.pdf", r),
                    format!("{}.png", r),
                    format!("{}.jpg", r),
                    format!("{}.jpeg", r),
                    format!("{}.eps", r),
                ]
            };
            for cand in candidates {
                if all_set.contains(&cand) {
                    referenced.insert(cand.clone());
                    if cand.ends_with(".tex") && !visited_tex.contains(&cand) {
                        queue.push(cand);
                    }
                }
            }
        }
    }

    referenced
}

pub fn analyze_arxiv_readiness(
    project_root: &str,
    main_file: &str,
) -> Result<ArxivReadinessReport, String> {
    let root = Path::new(project_root);
    if !root.is_dir() {
        return Err(format!("项目目录不存在: {}", project_root));
    }
    let main_abs = root.join(main_file);
    if !main_abs.is_file() {
        return Err(format!("主入口文件不存在: {}", main_file));
    }

    let all_files = collect_all_project_files(root);
    let ref_set = trace_referenced_files(root, main_file, &all_files);

    let mut referenced_files = Vec::new();
    let mut unused_files = Vec::new();
    let mut total_size_bytes = 0u64;
    let mut comment_line_count = 0usize;

    for (rel, abs, size) in &all_files {
        total_size_bytes += *size;
        if ref_set.contains(rel) {
            referenced_files.push(rel.clone());
        } else {
            unused_files.push(rel.clone());
        }
        if rel.ends_with(".tex") {
            if let Ok(txt) = fs::read_to_string(abs) {
                let (_, c) = strip_latex_comments(&txt);
                comment_line_count += c;
            }
        }
    }

    let main_src = fs::read_to_string(&main_abs).unwrap_or_default();
    let uses_bibliography = main_src.contains("\\bibliography{")
        || main_src.contains("\\addbibresource{")
        || main_src.contains("\\printbibliography");
    let bbl_path = find_compiled_bbl(root, main_file);
    let bbl_found = bbl_path.is_some();

    let uses_xetex = main_src.contains("ctex")
        || main_src.contains("xeCJK")
        || main_src.contains("fontspec");
    let needs_pdfoutput = !uses_xetex && !main_src.contains("\\pdfoutput=1");

    let mut warnings = Vec::new();
    if uses_bibliography && !bbl_found {
        warnings.push("项目使用了参考文献，但尚未发现已编译的 .bbl 文件。arXiv 不会运行 BibTeX，请先完整编译一次再打包！".to_string());
    }
    if uses_xetex {
        warnings.push("检测到 XeLaTeX/ctex/fontspec 宏包：投稿 arXiv 时请确认目标学科分区支持 TeX Live 2023+ XeLaTeX，或切换为 pdfLaTeX 英文模板。".to_string());
    }
    if total_size_bytes > 50 * 1024 * 1024 {
        warnings.push("项目总大小超过 arXiv 50 MB 限制，建议开启「仅保留被引用文件」并压缩高分辨率大图。".to_string());
    }
    for cw in check_overleaf_case_compat(root) {
        warnings.push(cw.message);
    }

    Ok(ArxivReadinessReport {
        main_file: main_file.to_string(),
        total_files: all_files.len(),
        referenced_files,
        unused_files,
        total_size_bytes,
        bbl_found,
        bbl_path: bbl_path.map(|p| p.to_string_lossy().to_string()),
        uses_bibliography,
        comment_line_count,
        needs_pdfoutput,
        warnings,
    })
}

pub fn build_arxiv_package(opts: ArxivExportOptions) -> Result<ArxivExportResult, String> {
    let root = Path::new(&opts.project_root);
    let all_files = collect_all_project_files(root);
    let ref_set = trace_referenced_files(root, &opts.main_file, &all_files);
    let out_canonical = fs::canonicalize(&opts.output_path).ok();

    let mut staged: Vec<(String, Vec<u8>)> = Vec::new();
    let mut stripped_comment_lines = 0usize;
    let mut pruned_file_count = 0usize;

    for (rel, abs, _) in &all_files {
        if let (Some(ref oc), Ok(ec)) = (&out_canonical, fs::canonicalize(abs)) {
            if oc == &ec {
                continue;
            }
        }
        if opts.only_referenced_files && !ref_set.contains(rel) {
            pruned_file_count += 1;
            continue;
        }
        if rel.ends_with(".tex") {
            let mut text =
                fs::read_to_string(abs).map_err(|e| format!("读取 {} 失败: {}", rel, e))?;
            if opts.strip_comments {
                let (cleaned, count) = strip_latex_comments(&text);
                text = cleaned;
                stripped_comment_lines += count;
            }
            if opts.inject_pdfoutput && rel == &opts.main_file && !text.contains("\\pdfoutput=1") {
                text = format!("\\pdfoutput=1\n{}", text);
            }
            staged.push((rel.clone(), text.into_bytes()));
        } else {
            let bytes = fs::read(abs).map_err(|e| format!("读取 {} 失败: {}", rel, e))?;
            staged.push((rel.clone(), bytes));
        }
    }

    // Automatically embed compiled `<main>.bbl` required by arXiv!
    let mut included_bbl = false;
    if opts.include_bbl {
        if let Some(bbl_abs) = find_compiled_bbl(root, &opts.main_file) {
            let stem = Path::new(&opts.main_file)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("main");
            let bbl_rel = format!("{}.bbl", stem);
            if !staged.iter().any(|(r, _)| r == &bbl_rel) {
                if let Ok(bytes) = fs::read(&bbl_abs) {
                    staged.push((bbl_rel, bytes));
                    included_bbl = true;
                }
            } else {
                included_bbl = true;
            }
        }
    }

    let file_count = staged.len();
    if opts.format == "zip" {
        let out_file =
            fs::File::create(&opts.output_path).map_err(|e| format!("创建 ZIP 失败: {}", e))?;
        let mut zip = ZipWriter::new(out_file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for (rel, bytes) in staged {
            zip.start_file(&rel, options)
                .map_err(|e| format!("写入条目失败: {}", e))?;
            zip.write_all(&bytes)
                .map_err(|e| format!("写入数据失败: {}", e))?;
        }
        zip.finish().map_err(|e| format!("完成 ZIP 失败: {}", e))?;
    } else {
        let out_file = fs::File::create(&opts.output_path)
            .map_err(|e| format!("创建 tar.gz 失败: {}", e))?;
        let enc = GzEncoder::new(out_file, Compression::default());
        let mut tar = tar::Builder::new(enc);
        for (rel, bytes) in staged {
            let mut header = tar::Header::new_gnu();
            header.set_size(bytes.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            tar.append_data(&mut header, &rel, bytes.as_slice())
                .map_err(|e| format!("写入 tar 条目 {} 失败: {}", rel, e))?;
        }
        let enc = tar.into_inner().map_err(|e| format!("完成 tar 失败: {}", e))?;
        enc.finish().map_err(|e| format!("完成 gzip 失败: {}", e))?;
    }

    let archive_size_bytes = fs::metadata(&opts.output_path).map(|m| m.len()).unwrap_or(0);

    Ok(ArxivExportResult {
        output_path: opts.output_path,
        file_count,
        archive_size_bytes,
        included_bbl,
        stripped_comment_lines,
        pruned_file_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn comment_stripper_preserves_escaped_percent_and_magic_header() {
        let input = "% !TEX program = pdflatex\n% private todo note\nAccuracy is 95\\% % reviewer note\n\\macro{%\n}\n";
        let (out, count) = strip_latex_comments(input);
        assert!(out.contains("% !TEX program = pdflatex"));
        assert!(!out.contains("private todo note"));
        assert!(!out.contains("reviewer note"));
        assert!(out.contains("95\\%"));
        assert!(out.contains("\\macro{%"));
        assert_eq!(count, 2);
    }

    #[test]
    fn builds_clean_arxiv_targz_and_prunes_unused() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        fs::write(
            root.join("main.tex"),
            "\\documentclass{article}\n% secret note\n\\begin{document}\nHello\\end{document}\n",
        )
        .unwrap();
        fs::write(root.join("scratch.tex"), "unused draft").unwrap();

        let report = analyze_arxiv_readiness(&root.to_string_lossy(), "main.tex").unwrap();
        assert_eq!(report.unused_files, vec!["scratch.tex".to_string()]);
        assert_eq!(report.comment_line_count, 1);

        let out_tgz = root.join("arxiv-sub.tar.gz");
        let res = build_arxiv_package(ArxivExportOptions {
            project_root: root.to_string_lossy().to_string(),
            main_file: "main.tex".to_string(),
            output_path: out_tgz.to_string_lossy().to_string(),
            strip_comments: true,
            include_bbl: true,
            inject_pdfoutput: true,
            only_referenced_files: true,
            format: "tar.gz".to_string(),
        })
        .unwrap();
        assert_eq!(res.file_count, 1);
        assert_eq!(res.pruned_file_count, 1);
        assert!(out_tgz.is_file());
    }
}
