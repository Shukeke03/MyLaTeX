use std::path::{Path, PathBuf};
use std::process::Command;

use crate::models::{SyncTexForwardResult, SyncTexInverseResult, SyncTexRect};
use crate::tex_runtime::{
    apply_relocatable_tex_env, clean_path_for_display, detect_tex_runtime, find_tool_in_dir,
};

fn find_synctex_bin() -> Result<PathBuf, String> {
    let runtime = detect_tex_runtime();
    if runtime.available && runtime.has_synctex {
        if let Some(bin) = find_tool_in_dir(Path::new(&runtime.bin_dir), "synctex") {
            return Ok(bin);
        }
    }
    Err("未找到 synctex 可执行文件".to_string())
}

/// Forward search: source file + line + column -> PDF page & highlight boxes (in PDF points, top-left origin)
pub fn forward_search(
    project_root: &str,
    source_file: &str,
    line: u32,
    column: u32,
    pdf_path: &str,
) -> Result<SyncTexForwardResult, String> {
    let synctex_bin = find_synctex_bin()?;
    let root = Path::new(project_root);
    let abs_source = root.join(source_file);
    let input_spec = format!("{}:{}:{}", line, column, abs_source.to_string_lossy());

    let mut cmd = Command::new(&synctex_bin);
    cmd.args(["view", "-i", &input_spec, "-o", pdf_path])
        .current_dir(root);
    if let Some(parent) = synctex_bin.parent() {
        apply_relocatable_tex_env(&mut cmd, parent);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("执行 synctex view 失败: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut rects: Vec<SyncTexRect> = Vec::new();

    let mut cur_page: Option<u32> = None;
    let mut cur_h: Option<f64> = None;
    let mut cur_v: Option<f64> = None;
    let mut cur_w: Option<f64> = None;
    let mut cur_height: Option<f64> = None;

    let flush = |rects: &mut Vec<SyncTexRect>,
                 page: &mut Option<u32>,
                 h: &mut Option<f64>,
                 v: &mut Option<f64>,
                 w: &mut Option<f64>,
                 ht: &mut Option<f64>| {
        if let (Some(p), Some(x), Some(y)) = (*page, *h, *v) {
            let height = ht.unwrap_or(14.0).max(10.0);
            let width = w.unwrap_or(200.0).max(24.0);
            // synctex `v` is the baseline from top of page; box top is roughly `v - height`
            rects.push(SyncTexRect {
                page: p,
                x,
                y: (y - height).max(0.0),
                width,
                height: height + 4.0,
            });
        }
        *page = None;
        *h = None;
        *v = None;
        *w = None;
        *ht = None;
    };

    for raw in stdout.lines() {
        let l = raw.trim();
        if let Some(val) = l.strip_prefix("Page:") {
            flush(
                &mut rects,
                &mut cur_page,
                &mut cur_h,
                &mut cur_v,
                &mut cur_w,
                &mut cur_height,
            );
            cur_page = val.trim().parse::<u32>().ok();
        } else if let Some(val) = l.strip_prefix("h:") {
            cur_h = val.trim().parse::<f64>().ok();
        } else if let Some(val) = l.strip_prefix("v:") {
            cur_v = val.trim().parse::<f64>().ok();
        } else if let Some(val) = l.strip_prefix("W:") {
            cur_w = val.trim().parse::<f64>().ok();
        } else if let Some(val) = l.strip_prefix("H:") {
            cur_height = val.trim().parse::<f64>().ok();
        } else if l == "SyncTeX result end" {
            flush(
                &mut rects,
                &mut cur_page,
                &mut cur_h,
                &mut cur_v,
                &mut cur_w,
                &mut cur_height,
            );
        }
    }
    flush(
        &mut rects,
        &mut cur_page,
        &mut cur_h,
        &mut cur_v,
        &mut cur_w,
        &mut cur_height,
    );

    if let Some(first) = rects.first() {
        Ok(SyncTexForwardResult {
            page: first.page,
            x: first.x,
            y: first.y,
            rects,
        })
    } else {
        Err("SyncTeX 未找到对应的 PDF 位置（请先编译生成最新 PDF）".to_string())
    }
}

/// Inverse search: PDF page + (x, y) in PDF points (top-left origin) -> source file & line
pub fn inverse_search(
    project_root: &str,
    pdf_path: &str,
    page: u32,
    x: f64,
    y: f64,
) -> Result<SyncTexInverseResult, String> {
    let synctex_bin = find_synctex_bin()?;
    let root = Path::new(project_root);
    let spec = format!("{}:{:.2}:{:.2}:{}", page, x, y, pdf_path);

    let mut cmd = Command::new(&synctex_bin);
    cmd.args(["edit", "-o", &spec]).current_dir(root);
    if let Some(parent) = synctex_bin.parent() {
        apply_relocatable_tex_env(&mut cmd, parent);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("执行 synctex edit 失败: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut input_file: Option<String> = None;
    let mut line: Option<u32> = None;
    let mut column: u32 = 1;

    for raw in stdout.lines() {
        let l = raw.trim();
        if let Some(val) = l.strip_prefix("Input:") {
            input_file = Some(val.trim().to_string());
        } else if let Some(val) = l.strip_prefix("Line:") {
            if line.is_none() {
                line = val.trim().parse::<u32>().ok();
            }
        } else if let Some(val) = l.strip_prefix("Column:") {
            if let Ok(c) = val.trim().parse::<i32>() {
                column = if c > 0 { c as u32 } else { 1 };
            }
        }
    }

    let raw_input = input_file.ok_or_else(|| "SyncTeX 反向定位未匹配到源文件".to_string())?;
    let line_num = line.unwrap_or(1).max(1);

    // Normalize path relative to project_root (handles `/project/./main.tex` and symlinks)
    let normalized = normalize_source_path(root, &raw_input);

    Ok(SyncTexInverseResult {
        file: normalized,
        line: line_num,
        column,
    })
}

fn normalize_source_path(project_root: &Path, raw_input: &str) -> String {
    let cleaned = raw_input
        .replace("\\.\\", "\\")
        .replace("/./", "/");
    let raw_path = Path::new(&cleaned);

    let canonical_root = std::fs::canonicalize(project_root)
        .map(|p| clean_path_for_display(&p))
        .unwrap_or_else(|_| clean_path_for_display(project_root));
    if let Ok(canonical_file) = std::fs::canonicalize(raw_path).map(|p| clean_path_for_display(&p)) {
        if let Ok(rel) = canonical_file.strip_prefix(&canonical_root) {
            return rel.to_string_lossy().replace('\\', "/");
        }
        #[cfg(windows)]
        {
            let root_lower = canonical_root.to_string_lossy().replace('\\', "/").to_lowercase();
            let file_norm = canonical_file.to_string_lossy().replace('\\', "/");
            if file_norm.to_lowercase().starts_with(&format!("{}/", root_lower.trim_end_matches('/'))) {
                return file_norm[root_lower.trim_end_matches('/').len() + 1..].to_string();
            }
        }
    }

    if let Ok(rel) = raw_path.strip_prefix(project_root) {
        return rel.to_string_lossy().replace('\\', "/");
    }

    cleaned
        .replace('\\', "/")
        .trim_start_matches("./")
        .to_string()
}
