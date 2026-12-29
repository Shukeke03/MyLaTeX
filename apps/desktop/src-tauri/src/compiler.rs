use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;
use walkdir::WalkDir;

use crate::log_parser::parse_latex_log;
use crate::models::{
    CompileProgressEvent, CompileRequest, CompileResult, CompilerEngine, DiagnosticSeverity,
};
use crate::project::check_overleaf_case_compat;
use crate::tex_runtime::{
    apply_relocatable_tex_env_tokio, detect_tex_runtime, find_tool_in_dir, to_tex_path_string,
};
#[cfg(windows)]
use crate::tex_runtime::hide_console_window;

#[derive(Default)]
pub struct CompilerState {
    active_pids: Arc<Mutex<HashMap<String, u32>>>,
}

impl CompilerState {
    pub fn new() -> Self {
        Self::default()
    }
}

pub fn build_dir_for_main(project_root: &Path, main_file: &str) -> PathBuf {
    let mut hasher = Sha256::new();
    hasher.update(main_file.as_bytes());
    let digest = format!("{:x}", hasher.finalize());
    project_root
        .join(".mylatex")
        .join("build")
        .join(&digest[..12])
}

/// Mirrors the project's subdirectory tree inside `outdir` so `\include{chapters/ch1}`
/// never fails with `I can't write on file 'chapters/ch1.aux'`.
fn mirror_subdirectories(project_root: &Path, outdir: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(outdir)?;
    for entry in WalkDir::new(project_root)
        .min_depth(1)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            name != ".git" && name != ".mylatex" && name != "node_modules" && name != "target"
        })
        .flatten()
    {
        if entry.file_type().is_dir() {
            if let Ok(rel) = entry.path().strip_prefix(project_root) {
                let target = outdir.join(rel);
                if !target.exists() {
                    let _ = std::fs::create_dir_all(target);
                }
            }
        }
    }
    Ok(())
}

fn classify_progress_line(line: &str) -> Option<(&'static str, String)> {
    let trimmed = line.trim();
    if trimmed.contains("Running 'pdflatex") {
        return Some(("compiling", "正在运行 pdfLaTeX...".to_string()));
    }
    if trimmed.contains("Running 'xelatex") {
        return Some(("compiling", "正在运行 XeLaTeX...".to_string()));
    }
    if trimmed.contains("Running 'lualatex") {
        return Some(("compiling", "正在运行 LuaLaTeX...".to_string()));
    }
    if trimmed.contains("Running 'biber") {
        return Some(("bibliography", "正在运行 Biber 处理参考文献...".to_string()));
    }
    if trimmed.contains("Running 'bibtex") {
        return Some(("bibliography", "正在运行 BibTeX 处理参考文献...".to_string()));
    }
    if trimmed.contains("Running 'makeindex") || trimmed.contains("Running 'makeglossaries") {
        return Some(("indexing", "正在生成索引与术语表...".to_string()));
    }
    if trimmed.starts_with("Latexmk: All targets") {
        return Some(("finishing", "编译完成，正在刷新 PDF 预览...".to_string()));
    }
    None
}

pub async fn run_compile(
    app: &AppHandle,
    state: &CompilerState,
    req: CompileRequest,
) -> Result<CompileResult, String> {
    let started = Instant::now();
    let project_root = PathBuf::from(&req.project_root);
    if !project_root.is_dir() {
        return Err(format!("项目目录不存在: {}", req.project_root));
    }

    let main_path = project_root.join(&req.main_file);
    if !main_path.is_file() {
        return Err(format!("主文件不存在: {}", req.main_file));
    }

    let runtime = detect_tex_runtime();
    if !runtime.available {
        return Err("未检测到可用的 TeX 运行时（请在「TeX 运行时管理」中导入离线包或安装 TeX Live）".to_string());
    }

    let outdir = build_dir_for_main(&project_root, &req.main_file);
    if req.clean_build && outdir.exists() {
        let _ = std::fs::remove_dir_all(&outdir);
    }
    mirror_subdirectories(&project_root, &outdir)
        .map_err(|e| format!("初始化构建目录失败: {}", e))?;

    // Cancel any previous compile running for this project
    {
        let mut active = state.active_pids.lock().await;
        if let Some(old_pid) = active.remove(&req.project_root) {
            terminate_pid(old_pid);
        }
    }

    let _ = app.emit(
        "compile:progress",
        CompileProgressEvent {
            project_root: req.project_root.clone(),
            stage: "starting".to_string(),
            detail: format!("启动 {} 编译 {}...", req.engine.display_name(), req.main_file),
        },
    );

    let bin_dir = PathBuf::from(&runtime.bin_dir);
    let outdir_str = to_tex_path_string(&outdir);

    let mut cmd = if let Some(latexmk_bin) = find_tool_in_dir(&bin_dir, "latexmk") {
        let mut c = Command::new(latexmk_bin);
        match req.engine {
            CompilerEngine::PdfLatex => {
                c.arg("-pdf");
            }
            CompilerEngine::XeLatex => {
                c.arg("-xelatex");
            }
            CompilerEngine::LuaLatex => {
                c.arg("-lualatex");
            }
            CompilerEngine::LatexDvipdf => {
                c.arg("-pdfdvi");
            }
        }
        c.arg("-synctex=1");
        c.arg("-file-line-error");
        if req.stop_on_first_error {
            c.arg("-halt-on-error");
            c.arg("-interaction=nonstopmode");
        } else {
            c.arg("-interaction=nonstopmode");
            c.arg("-f");
        }
        if req.shell_escape {
            c.arg("-shell-escape");
        }
        if req.draft_mode {
            c.args(["-e", "$max_repeat=1;"]);
        }
        c.arg(format!("-outdir={}", outdir_str));
        c.arg(&req.main_file);
        c
    } else {
        let engine_name = match req.engine {
            CompilerEngine::PdfLatex => "pdflatex",
            CompilerEngine::XeLatex => "xelatex",
            CompilerEngine::LuaLatex => "lualatex",
            CompilerEngine::LatexDvipdf => "pdflatex",
        };
        let engine_bin = find_tool_in_dir(&bin_dir, engine_name)
            .unwrap_or_else(|| bin_dir.join(engine_name));
        let mut c = Command::new(engine_bin);
        c.arg("-synctex=1");
        c.arg("-file-line-error");
        c.arg("-interaction=nonstopmode");
        if req.stop_on_first_error {
            c.arg("-halt-on-error");
        }
        if req.shell_escape {
            c.arg("-shell-escape");
        }
        c.arg(format!("-output-directory={}", outdir_str));
        c.arg(&req.main_file);
        c
    };

    // Inject TeX search paths (using `;` on Windows & `:` on Unix for kpathsea),
    // eliminate 79-column log wrapping & isolate relocatable bundle env!
    #[cfg(windows)]
    let texinputs = format!("{}//;", to_tex_path_string(&project_root));
    #[cfg(not(windows))]
    let texinputs = format!("{}//:", project_root.to_string_lossy());
    cmd.current_dir(&project_root)
        .env("TEXINPUTS", &texinputs)
        .env("BIBINPUTS", &texinputs)
        .env("BSTINPUTS", &texinputs)
        .env("max_print_line", "10000")
        .env("error_line", "254")
        .env("half_error_line", "238")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    apply_relocatable_tex_env_tokio(&mut cmd, &bin_dir);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法启动编译进程: {}", e))?;

    if let Some(pid) = child.id() {
        state
            .active_pids
            .lock()
            .await
            .insert(req.project_root.clone(), pid);
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let app_out = app.clone();
    let proj_out = req.project_root.clone();

    let stdout_task = tokio::spawn(async move {
        let mut buf = String::new();
        if let Some(out) = stdout {
            let mut reader = BufReader::new(out).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                if let Some((stage, detail)) = classify_progress_line(&line) {
                    let _ = app_out.emit(
                        "compile:progress",
                        CompileProgressEvent {
                            project_root: proj_out.clone(),
                            stage: stage.to_string(),
                            detail,
                        },
                    );
                }
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        buf
    });

    let stderr_task = tokio::spawn(async move {
        let mut buf = String::new();
        if let Some(err) = stderr {
            let mut reader = BufReader::new(err).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
        buf
    });

    let status = child
        .wait()
        .await
        .map_err(|e| format!("等待编译进程失败: {}", e))?;

    state.active_pids.lock().await.remove(&req.project_root);

    let stdout_text = stdout_task.await.unwrap_or_default();
    let stderr_text = stderr_task.await.unwrap_or_default();

    // Locate compiled PDF and detailed `.log` inside outdir
    let main_stem = Path::new(&req.main_file)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("main");
    let main_parent = Path::new(&req.main_file).parent().unwrap_or(Path::new(""));

    let candidate_pdf_nested = outdir.join(main_parent).join(format!("{}.pdf", main_stem));
    let candidate_pdf_flat = outdir.join(format!("{}.pdf", main_stem));
    let pdf_path = if candidate_pdf_flat.is_file() {
        Some(candidate_pdf_flat)
    } else if candidate_pdf_nested.is_file() {
        Some(candidate_pdf_nested)
    } else {
        None
    };

    let candidate_log_flat = outdir.join(format!("{}.log", main_stem));
    let candidate_log_nested = outdir.join(main_parent).join(format!("{}.log", main_stem));
    let log_path = if candidate_log_flat.is_file() {
        Some(candidate_log_flat)
    } else if candidate_log_nested.is_file() {
        Some(candidate_log_nested)
    } else {
        None
    };

    let tex_log_content = log_path
        .as_ref()
        .and_then(|p| std::fs::read(p).ok())
        .map(|bytes| String::from_utf8_lossy(&bytes).to_string())
        .unwrap_or_default();

    // Combine latexmk console output + detailed TeX .log for comprehensive parsing
    let combined_log = if tex_log_content.is_empty() {
        format!("{}\n{}", stdout_text, stderr_text)
    } else {
        format!(
            "=== TeX Log ({}) ===\n{}\n\n=== Latexmk Output ===\n{}\n{}",
            log_path
                .as_ref()
                .map(|p| p.display().to_string())
                .unwrap_or_default(),
            tex_log_content,
            stdout_text,
            stderr_text
        )
    };

    let mut diagnostics = parse_latex_log(&combined_log, &project_root, &req.main_file);
    let compat_warnings = check_overleaf_case_compat(&project_root);
    diagnostics.extend(compat_warnings);
    let error_count = diagnostics
        .iter()
        .filter(|d| d.severity == DiagnosticSeverity::Error)
        .count();
    let warning_count = diagnostics
        .iter()
        .filter(|d| d.severity == DiagnosticSeverity::Warning)
        .count();

    let exit_code = status.code().unwrap_or(-1);
    let success = status.success() && pdf_path.is_some();
    let pdf_version = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(1);

    Ok(CompileResult {
        success,
        exit_code,
        pdf_path: pdf_path.map(|p| p.to_string_lossy().to_string()),
        log_path: log_path.map(|p| p.to_string_lossy().to_string()),
        raw_log: combined_log,
        diagnostics,
        error_count,
        warning_count,
        elapsed_ms: started.elapsed().as_millis() as u64,
        engine_used: req.engine,
        pdf_version,
    })
}

fn terminate_pid(pid: u32) {
    #[cfg(unix)]
    {
        let _ = std::process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status();
    }
    #[cfg(windows)]
    {
        let mut kill_cmd = std::process::Command::new("taskkill");
        kill_cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        hide_console_window(&mut kill_cmd);
        let _ = kill_cmd.status();
    }
}

pub async fn cancel_compile(state: &CompilerState, project_root: &str) -> bool {
    let mut active = state.active_pids.lock().await;
    if let Some(pid) = active.remove(project_root) {
        terminate_pid(pid);
        return true;
    }
    false
}
