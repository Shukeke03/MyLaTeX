mod ai_client;
mod arxiv;
mod compiler;
mod git_ops;
mod history;
mod linter;
mod log_parser;
mod lsp;
mod models;
mod package_resolver;
mod plugins;
mod project;
mod synctex;
mod templates;
mod tex_runtime;
mod zotero;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::compiler::CompilerState;
use crate::lsp::LspState;
use crate::models::{
    CompileRequest, CompileResult, DiagnosticItem, FileDiffResult, GitCommitEntry, GitStatusInfo,
    HistorySnapshot, LspCompletionItem, LspLocation, LspRenameResult, LspStatus,
    PackageLookupResult, ProjectIndex, ProjectInfo, SearchMatch, SyncTexForwardResult,
    SyncTexInverseResult, TemplateMeta, TexRuntimeInfo, WordCountResult, ZoteroEntry,
    ZoteroSourceInfo,
};

#[tauri::command]
fn get_tex_runtime() -> TexRuntimeInfo {
    tex_runtime::detect_tex_runtime()
}

#[tauri::command]
fn list_tex_runtimes() -> Vec<TexRuntimeInfo> {
    tex_runtime::list_tex_runtimes()
}

#[tauri::command]
fn set_active_tex_runtime(bin_dir: Option<String>) -> Result<TexRuntimeInfo, String> {
    tex_runtime::set_active_tex_bin(bin_dir)
}

#[tauri::command]
async fn import_texpack_archive(archive_path: String) -> Result<TexRuntimeInfo, String> {
    tokio::task::spawn_blocking(move || tex_runtime::import_texpack_archive(&archive_path))
        .await
        .map_err(|e| format!("导入离线包任务异常: {}", e))?
}

#[tauri::command]
fn lookup_missing_package(query: String) -> Option<PackageLookupResult> {
    package_resolver::lookup_package_for_file(&query)
}

#[tauri::command]
async fn install_tex_package(package_name: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || package_resolver::install_package_via_tlmgr(&package_name))
        .await
        .map_err(|e| format!("宏包安装任务异常: {}", e))?
}

#[tauri::command]
fn list_templates() -> Vec<TemplateMeta> {
    templates::list_templates()
}

#[tauri::command]
fn open_project(root_path: String) -> Result<ProjectInfo, String> {
    project::open_project(&root_path)
}

#[tauri::command]
fn create_starter_project(
    template: String,
    target_dir: Option<String>,
) -> Result<ProjectInfo, String> {
    project::create_starter_project(&template, target_dir)
}

#[tauri::command]
fn read_text_file(project_root: String, rel_path: String) -> Result<String, String> {
    project::read_text_file(&project_root, &rel_path)
}

#[tauri::command]
fn write_text_file(project_root: String, rel_path: String, content: String) -> Result<(), String> {
    project::write_text_file(&project_root, &rel_path, &content)
}

#[tauri::command]
fn save_project_binary_file(
    project_root: String,
    rel_path: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    project::save_project_binary_file(&project_root, &rel_path, &bytes)
}

#[tauri::command]
fn create_file(
    project_root: String,
    rel_path: String,
    initial_content: Option<String>,
) -> Result<(), String> {
    project::create_file(&project_root, &rel_path, &initial_content.unwrap_or_default())
}

#[tauri::command]
fn create_dir(project_root: String, rel_path: String) -> Result<(), String> {
    project::create_dir(&project_root, &rel_path)
}

#[tauri::command]
fn rename_path(project_root: String, old_rel: String, new_rel: String) -> Result<(), String> {
    project::rename_path(&project_root, &old_rel, &new_rel)
}

#[tauri::command]
fn delete_path(project_root: String, rel_path: String) -> Result<(), String> {
    project::delete_path(&project_root, &rel_path)
}

#[tauri::command]
fn index_project(project_root: String) -> Result<ProjectIndex, String> {
    project::index_project(&project_root)
}

#[tauri::command]
async fn compile_project(
    app: AppHandle,
    state: State<'_, CompilerState>,
    request: CompileRequest,
) -> Result<CompileResult, String> {
    let project_root = request.project_root.clone();
    let result = compiler::run_compile(&app, &state, request).await?;
    if result.success {
        let root_clone = project_root;
        let _ = tokio::task::spawn_blocking(move || {
            let _ = history::create_snapshot(&root_clone, None, "compile");
        })
        .await;
    }
    Ok(result)
}

#[tauri::command]
async fn cancel_compile(
    state: State<'_, CompilerState>,
    project_root: String,
) -> Result<bool, String> {
    Ok(compiler::cancel_compile(&state, &project_root).await)
}

/// Zero-copy raw binary IPC for fast PDF loading in PDF.js (no Base64 overhead).
#[tauri::command]
fn read_binary_file(file_path: String) -> Result<Response, String> {
    let bytes = fs::read(&file_path).map_err(|e| format!("读取二进制文件失败: {}", e))?;
    Ok(Response::new(bytes))
}

#[tauri::command]
fn read_project_binary_file(project_root: String, rel_path: String) -> Result<Response, String> {
    let target = project::safe_join(Path::new(&project_root), &rel_path)?;
    let bytes = fs::read(&target).map_err(|e| format!("读取项目资源失败: {}", e))?;
    Ok(Response::new(bytes))
}

#[tauri::command]
fn synctex_forward(
    project_root: String,
    source_file: String,
    line: u32,
    column: u32,
    pdf_path: String,
) -> Result<SyncTexForwardResult, String> {
    synctex::forward_search(&project_root, &source_file, line, column, &pdf_path)
}

#[tauri::command]
fn synctex_inverse(
    project_root: String,
    pdf_path: String,
    page: u32,
    x: f64,
    y: f64,
) -> Result<SyncTexInverseResult, String> {
    synctex::inverse_search(&project_root, &pdf_path, page, x, y)
}

#[tauri::command]
fn import_overleaf_zip(zip_path: String, destination_dir: String) -> Result<ProjectInfo, String> {
    project::import_overleaf_zip(&zip_path, &destination_dir)
}

#[tauri::command]
fn export_overleaf_zip(project_root: String, output_zip_path: String) -> Result<usize, String> {
    project::export_overleaf_zip(&project_root, &output_zip_path)
}

#[tauri::command]
fn export_compiled_pdf(pdf_path: String, output_pdf_path: String) -> Result<(), String> {
    project::export_compiled_pdf(&pdf_path, &output_pdf_path)
}

#[tauri::command]
fn run_word_count(project_root: String, main_file: String) -> Result<WordCountResult, String> {
    project::run_texcount(&project_root, &main_file)
}

#[tauri::command]
fn search_in_project(
    project_root: String,
    query: String,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    project::search_in_project(&project_root, &query, case_sensitive)
}

// === Phase 2: texlab LSP commands ===
#[tauri::command]
async fn lsp_start(
    state: State<'_, LspState>,
    project_root: String,
) -> Result<LspStatus, String> {
    lsp::start_or_get_status(&state, &project_root).await
}

#[tauri::command]
async fn lsp_sync_document(
    state: State<'_, LspState>,
    project_root: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    lsp::sync_document(&state, &project_root, &rel_path, &content).await
}

#[tauri::command]
async fn lsp_definition(
    state: State<'_, LspState>,
    project_root: String,
    rel_path: String,
    line: u32,
    column: u32,
) -> Result<Vec<LspLocation>, String> {
    lsp::goto_definition(&state, &project_root, &rel_path, line, column).await
}

#[tauri::command]
async fn lsp_references(
    state: State<'_, LspState>,
    project_root: String,
    rel_path: String,
    line: u32,
    column: u32,
) -> Result<Vec<LspLocation>, String> {
    lsp::find_references(&state, &project_root, &rel_path, line, column).await
}

#[tauri::command]
async fn lsp_hover(
    state: State<'_, LspState>,
    rel_path: String,
    line: u32,
    column: u32,
) -> Result<Option<String>, String> {
    lsp::hover(&state, &rel_path, line, column).await
}

#[tauri::command]
async fn lsp_completion(
    state: State<'_, LspState>,
    rel_path: String,
    line: u32,
    column: u32,
) -> Result<Vec<LspCompletionItem>, String> {
    lsp::completion(&state, &rel_path, line, column).await
}

#[tauri::command]
async fn lsp_rename(
    state: State<'_, LspState>,
    project_root: String,
    rel_path: String,
    line: u32,
    column: u32,
    new_name: String,
) -> Result<LspRenameResult, String> {
    lsp::rename_symbol(&state, &project_root, &rel_path, line, column, &new_name).await
}

// === Phase 3: Local Version History & Diff ===
#[tauri::command]
fn list_history_snapshots(project_root: String) -> Result<Vec<HistorySnapshot>, String> {
    history::list_snapshots(&project_root)
}

#[tauri::command]
fn create_history_snapshot(
    project_root: String,
    label: Option<String>,
) -> Result<HistorySnapshot, String> {
    history::create_snapshot(&project_root, label, "manual")
}

#[tauri::command]
fn diff_history_snapshot(
    project_root: String,
    snapshot_id: String,
    rel_file: Option<String>,
) -> Result<Vec<FileDiffResult>, String> {
    history::diff_snapshot(&project_root, &snapshot_id, rel_file)
}

#[tauri::command]
fn restore_history_snapshot(
    project_root: String,
    snapshot_id: String,
    rel_file: Option<String>,
) -> Result<Vec<String>, String> {
    history::restore_snapshot(&project_root, &snapshot_id, rel_file)
}

// === Phase 3: Built-in Git Panel ===
#[tauri::command]
fn git_status(project_root: String) -> Result<GitStatusInfo, String> {
    git_ops::git_status(&project_root)
}

#[tauri::command]
fn git_init(project_root: String) -> Result<GitStatusInfo, String> {
    git_ops::git_init(&project_root)
}

#[tauri::command]
fn git_stage(project_root: String, paths: Vec<String>) -> Result<GitStatusInfo, String> {
    git_ops::git_stage(&project_root, paths)
}

#[tauri::command]
fn git_unstage(project_root: String, paths: Vec<String>) -> Result<GitStatusInfo, String> {
    git_ops::git_unstage(&project_root, paths)
}

#[tauri::command]
fn git_discard(project_root: String, rel_path: String) -> Result<GitStatusInfo, String> {
    git_ops::git_discard(&project_root, &rel_path)
}

#[tauri::command]
fn git_commit(project_root: String, message: String) -> Result<GitStatusInfo, String> {
    git_ops::git_commit(&project_root, &message)
}

#[tauri::command]
fn git_log(project_root: String, limit: Option<usize>) -> Result<Vec<GitCommitEntry>, String> {
    git_ops::git_log(&project_root, limit.unwrap_or(20))
}

#[tauri::command]
fn git_diff_file(
    project_root: String,
    rel_path: String,
    staged: bool,
) -> Result<FileDiffResult, String> {
    git_ops::git_diff_file(&project_root, &rel_path, staged)
}

#[tauri::command]
fn git_branches(project_root: String) -> Result<Vec<String>, String> {
    git_ops::git_branches(&project_root)
}

#[tauri::command]
fn git_checkout(
    project_root: String,
    branch: String,
    create: bool,
) -> Result<GitStatusInfo, String> {
    git_ops::git_checkout(&project_root, &branch, create)
}

#[tauri::command]
async fn git_sync(project_root: String, action: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || git_ops::git_sync(&project_root, &action))
        .await
        .map_err(|e| format!("Git 同步任务异常: {}", e))?
}

// === Phase 3: Offline Zotero Integration ===
#[tauri::command]
fn detect_zotero_sources() -> Vec<ZoteroSourceInfo> {
    zotero::detect_zotero_sources()
}

#[tauri::command]
async fn query_zotero_library(
    source_path: String,
    query: Option<String>,
) -> Result<Vec<ZoteroEntry>, String> {
    tokio::task::spawn_blocking(move || zotero::query_zotero_library(&source_path, query))
        .await
        .map_err(|e| format!("读取文献库任务异常: {}", e))?
}

#[tauri::command]
fn sync_zotero_entries_to_bib(
    project_root: String,
    bib_rel_path: String,
    entries: Vec<ZoteroEntry>,
) -> Result<usize, String> {
    zotero::sync_entries_to_bib(&project_root, &bib_rel_path, entries)
}

// === Phase 3: ChkTeX + Offline Academic Spellcheck ===
#[tauri::command]
async fn lint_latex_buffer(rel_path: String, content: String) -> Result<Vec<DiagnosticItem>, String> {
    tokio::task::spawn_blocking(move || linter::lint_latex_buffer(&rel_path, &content))
        .await
        .map_err(|e| format!("语法检查任务异常: {}", e))
}

// === Phase 4: AI Assistant (OpenAI + Google AI Studio / Gemini Chat) ===
#[tauri::command]
fn get_ai_config() -> ai_client::AiConfig {
    ai_client::load_ai_config()
}

#[tauri::command]
fn save_ai_config(config: ai_client::AiConfig) -> Result<ai_client::AiConfig, String> {
    ai_client::save_ai_config(config)
}

#[tauri::command]
async fn run_ai_chat(request: ai_client::AiChatRequest) -> Result<ai_client::AiChatResponse, String> {
    ai_client::run_ai_chat(request).await
}

#[tauri::command]
async fn test_ai_connection(
    config: ai_client::AiConfig,
    provider: String,
) -> ai_client::AiConnectionTestResult {
    ai_client::test_ai_connection(config, provider).await
}

#[tauri::command]
async fn fetch_ai_models(
    config: ai_client::AiConfig,
    provider: String,
) -> Result<Vec<ai_client::AiModelOption>, String> {
    ai_client::fetch_ai_models(config, provider).await
}

// === Phase 4: arXiv Submission Packager ===
#[tauri::command]
fn analyze_arxiv_readiness(
    project_root: String,
    main_file: String,
) -> Result<arxiv::ArxivReadinessReport, String> {
    arxiv::analyze_arxiv_readiness(&project_root, &main_file)
}

#[tauri::command]
async fn build_arxiv_package(
    options: arxiv::ArxivExportOptions,
) -> Result<arxiv::ArxivExportResult, String> {
    tokio::task::spawn_blocking(move || arxiv::build_arxiv_package(options))
        .await
        .map_err(|e| format!("arXiv 打包任务异常: {}", e))?
}

// === Phase 4: Extensible User Plugins ===
#[tauri::command]
fn list_plugins() -> Vec<plugins::UserPluginManifest> {
    plugins::list_plugins()
}

#[tauri::command]
fn save_plugin(
    manifest: plugins::UserPluginManifest,
) -> Result<Vec<plugins::UserPluginManifest>, String> {
    plugins::save_plugin(manifest)
}

#[tauri::command]
fn delete_plugin(plugin_id: String) -> Result<Vec<plugins::UserPluginManifest>, String> {
    plugins::delete_plugin(&plugin_id)
}

// === macOS / OS External File Association Open Handler ===
struct PendingOpenPaths(Mutex<Vec<String>>);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalOpenTarget {
    root_path: String,
    rel_file: Option<String>,
}

#[tauri::command]
fn take_pending_open_paths(state: State<'_, PendingOpenPaths>) -> Vec<String> {
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *guard)
}

#[tauri::command]
fn resolve_external_tex_target(path: String) -> Result<ExternalOpenTarget, String> {
    let raw = PathBuf::from(&path);
    let canonical = fs::canonicalize(&raw)
        .map(|p| tex_runtime::clean_path_for_display(&p))
        .unwrap_or_else(|_| tex_runtime::clean_path_for_display(&raw));
    if !canonical.exists() {
        return Err(format!("文件或目录不存在: {}", path));
    }
    if canonical.is_dir() {
        return Ok(ExternalOpenTarget {
            root_path: canonical.to_string_lossy().to_string(),
            rel_file: None,
        });
    }

    let parent = canonical
        .parent()
        .ok_or_else(|| "无法定位文件所在目录".to_string())?;

    // If a nested chapter/section .tex file is double-clicked (e.g. paper/sections/intro.tex),
    // detect whether the parent's parent is the real LaTeX project root (has main.tex / .git / .bib).
    let mut project_root = parent.to_path_buf();
    if let Some(grandparent) = parent.parent() {
        let gp_is_project = grandparent.join("main.tex").is_file()
            || grandparent.join(".git").exists()
            || grandparent.join("references.bib").is_file();
        let parent_has_main = parent.join("main.tex").is_file();
        if gp_is_project && !parent_has_main {
            project_root = grandparent.to_path_buf();
        }
    }

    let rel = canonical
        .strip_prefix(&project_root)
        .ok()
        .map(|p| p.to_string_lossy().replace('\\', "/"));

    Ok(ExternalOpenTarget {
        root_path: project_root.to_string_lossy().to_string(),
        rel_file: rel,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_cli_paths: Vec<String> = std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| Path::new(arg).exists())
        .collect();

    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let paths: Vec<String> = argv
                .into_iter()
                .skip(1)
                .filter(|arg| !arg.starts_with('-'))
                .filter(|arg| Path::new(arg).exists())
                .collect();
            if !paths.is_empty() {
                if let Some(state) = app.try_state::<PendingOpenPaths>() {
                    if let Ok(mut guard) = state.0.lock() {
                        guard.extend(paths.clone());
                    }
                }
                for p in paths {
                    let _ = app.emit("open:external-path", p);
                }
            }
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }));
    }

    let app = builder
        .manage(CompilerState::new())
        .manage(LspState::new())
        .manage(PendingOpenPaths(Mutex::new(initial_cli_paths)))
        .invoke_handler(tauri::generate_handler![
            take_pending_open_paths,
            resolve_external_tex_target,
            get_tex_runtime,
            list_tex_runtimes,
            set_active_tex_runtime,
            import_texpack_archive,
            lookup_missing_package,
            install_tex_package,
            list_templates,
            open_project,
            create_starter_project,
            read_text_file,
            write_text_file,
            save_project_binary_file,
            create_file,
            create_dir,
            rename_path,
            delete_path,
            index_project,
            compile_project,
            cancel_compile,
            read_binary_file,
            read_project_binary_file,
            synctex_forward,
            synctex_inverse,
            import_overleaf_zip,
            export_overleaf_zip,
            export_compiled_pdf,
            run_word_count,
            search_in_project,
            lsp_start,
            lsp_sync_document,
            lsp_definition,
            lsp_references,
            lsp_hover,
            lsp_completion,
            lsp_rename,
            list_history_snapshots,
            create_history_snapshot,
            diff_history_snapshot,
            restore_history_snapshot,
            git_status,
            git_init,
            git_stage,
            git_unstage,
            git_discard,
            git_commit,
            git_log,
            git_diff_file,
            git_branches,
            git_checkout,
            git_sync,
            detect_zotero_sources,
            query_zotero_library,
            sync_zotero_entries_to_bib,
            lint_latex_buffer,
            get_ai_config,
            save_ai_config,
            run_ai_chat,
            test_ai_connection,
            fetch_ai_models,
            analyze_arxiv_readiness,
            build_arxiv_package,
            list_plugins,
            save_plugin,
            delete_plugin,
        ])
        .build(tauri::generate_context!())
        .expect("error while building MyLaTeX desktop application");

    app.run(|app_handle, event| {
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = event {
            let mut opened: Vec<String> = Vec::new();
            for url in urls {
                if let Ok(file_path) = url.to_file_path() {
                    if let Some(s) = file_path.to_str() {
                        opened.push(s.to_string());
                    }
                }
            }
            if !opened.is_empty() {
                if let Some(state) = app_handle.try_state::<PendingOpenPaths>() {
                    if let Ok(mut guard) = state.0.lock() {
                        guard.extend(opened.clone());
                    }
                }
                for p in opened {
                    let _ = app_handle.emit("open:external-path", p);
                }
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        }
        #[cfg(not(any(target_os = "macos", target_os = "ios")))]
        let _ = (app_handle, event);
    });
}

#[cfg(test)]
mod e2e_tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn detects_local_tex_runtime_and_texlab() {
        let rt = tex_runtime::detect_tex_runtime();
        assert!(rt.available, "Expected TeX runtime to be detected");
        assert!(rt.has_latexmk);
        assert!(rt.has_pdflatex);
        assert!(rt.has_xelatex);
        assert!(rt.has_synctex);
        assert!(rt.has_chktex);
        assert!(rt.tlpdb_indexed_files > 15000);
        assert!(rt.has_texlab, "Expected texlab to be detected");
        let list = tex_runtime::list_tex_runtimes();
        assert!(!list.is_empty());
    }

    #[test]
    fn all_top_venue_templates_compile_cleanly() {
        let rt = tex_runtime::detect_tex_runtime();
        let bin_dir = Path::new(&rt.bin_dir);
        let all = templates::list_templates();
        assert_eq!(all.len(), 12);

        for tpl in all {
            let tmp = tempfile::tempdir().unwrap();
            let dir_str = tmp.path().to_string_lossy().to_string();
            let proj = templates::create_from_template(&tpl.id, Some(dir_str)).unwrap();
            assert_eq!(proj.main_file.as_deref(), Some("main.tex"));
            assert_eq!(
                proj.recommended_engine, tpl.engine,
                "Engine mismatch on template {}",
                tpl.id
            );

            let outdir = compiler::build_dir_for_main(tmp.path(), "main.tex");
            std::fs::create_dir_all(outdir.join("sections")).unwrap();

            let engine_flag = match tpl.engine {
                models::CompilerEngine::XeLatex => "-xelatex",
                models::CompilerEngine::LuaLatex => "-lualatex",
                _ => "-pdf",
            };
            let latexmk_bin = tex_runtime::find_tool_in_dir(bin_dir, "latexmk")
                .expect("latexmk binary should exist in runtime");
            let mut cmd = Command::new(latexmk_bin);
            cmd.args([
                engine_flag,
                "-synctex=1",
                "-file-line-error",
                "-interaction=nonstopmode",
                &format!("-outdir={}", tex_runtime::to_tex_path_string(&outdir)),
                "main.tex",
            ])
            .current_dir(tmp.path())
            .env("max_print_line", "10000");
            tex_runtime::apply_relocatable_tex_env(&mut cmd, bin_dir);

            let status = cmd.status().unwrap();
            assert!(
                status.success(),
                "Template `{}` failed to compile cleanly",
                tpl.id
            );
            assert!(
                outdir.join("main.pdf").is_file(),
                "Template `{}` did not produce main.pdf",
                tpl.id
            );
        }
    }

    #[test]
    fn binary_save_and_overleaf_case_compat_check() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_string_lossy().to_string();
        project::save_project_binary_file(&dir, "figures/diagram.png", &[137, 80, 78, 71]).unwrap();
        assert!(tmp.path().join("figures/diagram.png").is_file());

        project::write_text_file(
            &dir,
            "main.tex",
            "\\includegraphics{figures/Diagram.png}\n",
        )
        .unwrap();

        let warnings = project::check_overleaf_case_compat(tmp.path());
        assert_eq!(warnings.len(), 1);
        assert!(warnings[0].message.contains("figures/Diagram.png"));
    }

    #[tokio::test]
    async fn texlab_lsp_definition_references_and_rename() {
        if lsp::texlab_hint_path().is_none() {
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_string_lossy().to_string();
        templates::create_from_template("neurips", Some(dir.clone())).unwrap();

        let state = LspState::new();
        let status = lsp::start_or_get_status(&state, &dir).await.unwrap();
        assert!(status.running);

        for rel in ["main.tex", "sections/intro.tex", "sections/method.tex"] {
            let txt = project::read_text_file(&dir, rel).unwrap();
            lsp::sync_document(&state, &dir, rel, &txt).await.unwrap();
        }
        tokio::time::sleep(std::time::Duration::from_millis(350)).await;

        let intro = project::read_text_file(&dir, "sections/intro.tex").unwrap();
        let (ref_line, ref_col) = intro
            .lines()
            .enumerate()
            .find_map(|(i, l)| l.find("sec:method").map(|b| (i as u32 + 1, l[..b].chars().count() as u32 + 2)))
            .expect("sec:method reference should exist");

        let defs = lsp::goto_definition(&state, &dir, "sections/intro.tex", ref_line, ref_col)
            .await
            .unwrap();
        assert!(
            defs.iter().any(|d| d.file == "sections/method.tex"),
            "Expected Go-to-Definition to jump across files to sections/method.tex, got {:?}",
            defs
        );

        let refs = lsp::find_references(&state, &dir, "sections/intro.tex", ref_line, ref_col)
            .await
            .unwrap();
        assert!(refs.len() >= 2, "Expected >=2 cross-file references, got {:?}", refs);

        let renamed = lsp::rename_symbol(
            &state,
            &dir,
            "sections/intro.tex",
            ref_line,
            ref_col,
            "sec:methodology",
        )
        .await
        .unwrap();
        assert!(renamed.total_edits >= 2);
        let updated_method = project::read_text_file(&dir, "sections/method.tex").unwrap();
        assert!(updated_method.contains("\\label{sec:methodology}"));
    }
}
