use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex};
use url::Url;

use crate::models::{LspCompletionItem, LspLocation, LspRenameResult, LspStatus};
use crate::project::{read_text_file, safe_join, write_text_file};
use crate::tex_runtime::{
    apply_relocatable_tex_env_tokio, clean_path_for_display, detect_texlab_binary,
    hide_console_window, hide_console_window_tokio,
};

struct TexLabSession {
    project_root: String,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<i64, oneshot::Sender<Value>>>>,
    next_id: AtomicI64,
    opened_docs: HashMap<String, i32>,
    _child: Child,
}

#[derive(Default)]
pub struct LspState {
    session: Arc<Mutex<Option<TexLabSession>>>,
}

impl LspState {
    pub fn new() -> Self {
        Self::default()
    }
}

fn path_to_uri(path: &Path) -> Result<String, String> {
    let canonical = std::fs::canonicalize(path)
        .map(|p| clean_path_for_display(&p))
        .unwrap_or_else(|_| clean_path_for_display(path));
    Url::from_file_path(&canonical)
        .map(|u| u.to_string())
        .map_err(|_| format!("无法转换为 file URI: {}", canonical.display()))
}

fn uri_to_rel_path(project_root: &Path, uri: &str) -> Option<String> {
    let parsed = Url::parse(uri).ok()?;
    let file_path = parsed.to_file_path().ok()?;
    let canonical_root = std::fs::canonicalize(project_root)
        .map(|p| clean_path_for_display(&p))
        .unwrap_or_else(|_| clean_path_for_display(project_root));
    let canonical_file = std::fs::canonicalize(&file_path)
        .map(|p| clean_path_for_display(&p))
        .unwrap_or_else(|_| clean_path_for_display(&file_path));
    if let Ok(rel) = canonical_file.strip_prefix(&canonical_root) {
        return Some(rel.to_string_lossy().replace('\\', "/"));
    }
    #[cfg(windows)]
    {
        let root_str = canonical_root.to_string_lossy().replace('\\', "/");
        let root_trimmed = root_str.trim_end_matches('/');
        let file_str = canonical_file.to_string_lossy().replace('\\', "/");
        if file_str.to_lowercase().starts_with(&format!("{}/", root_trimmed.to_lowercase())) {
            return Some(file_str[root_trimmed.len() + 1..].to_string());
        }
    }
    None
}

async fn write_lsp_message(stdin: &Arc<Mutex<ChildStdin>>, payload: &Value) -> Result<(), String> {
    let body = serde_json::to_string(payload).map_err(|e| format!("序列化 LSP 消息失败: {}", e))?;
    let frame = format!("Content-Length: {}\r\n\r\n{}", body.len(), body);
    let mut guard = stdin.lock().await;
    guard
        .write_all(frame.as_bytes())
        .await
        .map_err(|e| format!("写入 texlab stdin 失败: {}", e))?;
    guard
        .flush()
        .await
        .map_err(|e| format!("刷新 texlab stdin 失败: {}", e))?;
    Ok(())
}

impl TexLabSession {
    async fn start(project_root: &str, texlab_bin: &Path) -> Result<Self, String> {
        let mut cmd = Command::new(texlab_bin);
        cmd.current_dir(project_root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        hide_console_window_tokio(&mut cmd);
        if let Some(parent) = texlab_bin.parent() {
            apply_relocatable_tex_env_tokio(&mut cmd, parent);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("无法启动 texlab 进程: {}", e))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "无法获取 texlab stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "无法获取 texlab stdout".to_string())?;

        let stdin_arc = Arc::new(Mutex::new(stdin));
        let pending: Arc<Mutex<HashMap<i64, oneshot::Sender<Value>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let pending_reader = Arc::clone(&pending);

        // Background LSP framing reader
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut content_length: usize = 0;
                let mut header_line = String::new();
                let mut eof = false;

                loop {
                    header_line.clear();
                    match reader.read_line(&mut header_line).await {
                        Ok(0) | Err(_) => {
                            eof = true;
                            break;
                        }
                        Ok(_) => {
                            let trimmed = header_line.trim();
                            if trimmed.is_empty() {
                                break;
                            }
                            if let Some(len_str) = trimmed.strip_prefix("Content-Length:") {
                                content_length = len_str.trim().parse::<usize>().unwrap_or(0);
                            }
                        }
                    }
                }
                if eof || content_length == 0 {
                    break;
                }

                let mut buf = vec![0u8; content_length];
                if reader.read_exact(&mut buf).await.is_err() {
                    break;
                }
                if let Ok(msg) = serde_json::from_slice::<Value>(&buf) {
                    if let Some(id) = msg.get("id").and_then(|v| v.as_i64()) {
                        // Only resolve responses (which contain `result` or `error`)
                        if msg.get("result").is_some() || msg.get("error").is_some() {
                            if let Some(tx) = pending_reader.lock().await.remove(&id) {
                                let _ = tx.send(msg);
                            }
                        }
                    }
                }
            }
        });

        let session = Self {
            project_root: project_root.to_string(),
            stdin: stdin_arc,
            pending,
            next_id: AtomicI64::new(1),
            opened_docs: HashMap::new(),
            _child: child,
        };

        let root_uri = path_to_uri(Path::new(project_root))?;
        let init_params = json!({
            "processId": std::process::id(),
            "rootUri": root_uri,
            "workspaceFolders": [{ "uri": root_uri, "name": "workspace" }],
            "capabilities": {
                "textDocument": {
                    "completion": { "completionItem": { "snippetSupport": false } },
                    "hover": { "contentFormat": ["markdown", "plaintext"] },
                    "definition": { "linkSupport": true },
                    "references": {},
                    "rename": { "prepareSupport": false }
                }
            }
        });

        let _ = session.request("initialize", init_params).await?;
        session.notify("initialized", json!({})).await?;

        Ok(session)
    }

    async fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = oneshot::channel();
        self.pending.lock().await.insert(id, tx);

        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params
        });
        write_lsp_message(&self.stdin, &payload).await?;

        let response = tokio::time::timeout(std::time::Duration::from_secs(6), rx)
            .await
            .map_err(|_| format!("texlab 请求 `{}` 超时", method))?
            .map_err(|_| format!("texlab 连接已中断 (`{}`)", method))?;

        if let Some(err) = response.get("error") {
            return Err(format!("texlab 错误: {}", err));
        }
        Ok(response.get("result").cloned().unwrap_or(Value::Null))
    }

    async fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        let payload = json!({
            "jsonrpc": "2.0",
            "method": method,
            "params": params
        });
        write_lsp_message(&self.stdin, &payload).await
    }

    async fn sync_doc(&mut self, rel_path: &str, content: &str) -> Result<String, String> {
        let full = safe_join(Path::new(&self.project_root), rel_path)?;
        let uri = path_to_uri(&full)?;
        let language_id = if rel_path.ends_with(".bib") {
            "bibtex"
        } else {
            "latex"
        };

        if let Some(ver) = self.opened_docs.get_mut(&uri) {
            *ver += 1;
            let next_ver = *ver;
            self.notify(
                "textDocument/didChange",
                json!({
                    "textDocument": { "uri": uri, "version": next_ver },
                    "contentChanges": [{ "text": content }]
                }),
            )
            .await?;
        } else {
            self.opened_docs.insert(uri.clone(), 1);
            self.notify(
                "textDocument/didOpen",
                json!({
                    "textDocument": {
                        "uri": uri,
                        "languageId": language_id,
                        "version": 1,
                        "text": content
                    }
                }),
            )
            .await?;
        }

        Ok(uri)
    }

    async fn ensure_doc_loaded(&mut self, rel_path: &str) -> Result<String, String> {
        let full = safe_join(Path::new(&self.project_root), rel_path)?;
        let uri = path_to_uri(&full)?;
        if !self.opened_docs.contains_key(&uri) {
            let content = read_text_file(&self.project_root, rel_path).unwrap_or_default();
            return self.sync_doc(rel_path, &content).await;
        }
        Ok(uri)
    }
}

pub async fn start_or_get_status(
    state: &LspState,
    project_root: &str,
) -> Result<LspStatus, String> {
    let Some(texlab_bin) = detect_texlab_binary() else {
        return Ok(LspStatus {
            available: false,
            running: false,
            binary_path: String::new(),
            version: "未检测到内置或系统 texlab".to_string(),
        });
    };

    let mut ver_cmd = std::process::Command::new(&texlab_bin);
    ver_cmd.arg("--version");
    hide_console_window(&mut ver_cmd);
    let version = ver_cmd
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| "texlab".to_string());

    let mut guard = state.session.lock().await;
    let needs_restart = match guard.as_ref() {
        Some(sess) => sess.project_root != project_root,
        None => true,
    };

    if needs_restart {
        if let Some(mut old) = guard.take() {
            let _ = old._child.kill().await;
        }
        let sess = TexLabSession::start(project_root, &texlab_bin).await?;
        *guard = Some(sess);
    }

    Ok(LspStatus {
        available: true,
        running: true,
        binary_path: texlab_bin.to_string_lossy().to_string(),
        version,
    })
}

pub async fn sync_document(
    state: &LspState,
    project_root: &str,
    rel_path: &str,
    content: &str,
) -> Result<(), String> {
    let mut guard = state.session.lock().await;
    if guard.is_none() {
        if let Some(bin) = detect_texlab_binary() {
            *guard = TexLabSession::start(project_root, &bin).await.ok();
        }
    }
    if let Some(ref mut sess) = *guard {
        if sess.project_root == project_root {
            let _ = sess.sync_doc(rel_path, content).await?;
        }
    }
    Ok(())
}

fn parse_locations(project_root: &Path, val: &Value) -> Vec<LspLocation> {
    let mut out = Vec::new();
    let arr: Vec<&Value> = if let Some(list) = val.as_array() {
        list.iter().collect()
    } else if val.is_object() {
        vec![val]
    } else {
        Vec::new()
    };

    for item in arr {
        // Handles both `Location` (`uri` + `range`) and `LocationLink` (`targetUri` + `targetSelectionRange`)
        let uri = item
            .get("uri")
            .or_else(|| item.get("targetUri"))
            .and_then(|v| v.as_str());
        let range = item
            .get("range")
            .or_else(|| item.get("targetSelectionRange"))
            .or_else(|| item.get("targetRange"));

        if let (Some(u), Some(r)) = (uri, range) {
            if let Some(rel) = uri_to_rel_path(project_root, u) {
                let line = r["start"]["line"].as_u64().unwrap_or(0) as u32 + 1;
                let col = r["start"]["character"].as_u64().unwrap_or(0) as u32 + 1;
                let preview = read_text_file(&project_root.to_string_lossy(), &rel)
                    .ok()
                    .and_then(|txt| {
                        txt.lines()
                            .nth((line.saturating_sub(1)) as usize)
                            .map(|l| l.trim().chars().take(120).collect::<String>())
                    })
                    .unwrap_or_default();
                out.push(LspLocation {
                    file: rel,
                    line,
                    column: col,
                    preview,
                });
            }
        }
    }
    out
}

pub async fn goto_definition(
    state: &LspState,
    project_root: &str,
    rel_path: &str,
    line: u32,
    column: u32,
) -> Result<Vec<LspLocation>, String> {
    let mut guard = state.session.lock().await;
    let sess = guard
        .as_mut()
        .ok_or_else(|| "texlab 尚未启动".to_string())?;
    let uri = sess.ensure_doc_loaded(rel_path).await?;

    let result = sess
        .request(
            "textDocument/definition",
            json!({
                "textDocument": { "uri": uri },
                "position": { "line": line.saturating_sub(1), "character": column.saturating_sub(1) }
            }),
        )
        .await?;

    Ok(parse_locations(Path::new(project_root), &result))
}

pub async fn find_references(
    state: &LspState,
    project_root: &str,
    rel_path: &str,
    line: u32,
    column: u32,
) -> Result<Vec<LspLocation>, String> {
    let mut guard = state.session.lock().await;
    let sess = guard
        .as_mut()
        .ok_or_else(|| "texlab 尚未启动".to_string())?;
    let uri = sess.ensure_doc_loaded(rel_path).await?;

    let result = sess
        .request(
            "textDocument/references",
            json!({
                "textDocument": { "uri": uri },
                "position": { "line": line.saturating_sub(1), "character": column.saturating_sub(1) },
                "context": { "includeDeclaration": true }
            }),
        )
        .await?;

    Ok(parse_locations(Path::new(project_root), &result))
}

pub async fn hover(
    state: &LspState,
    rel_path: &str,
    line: u32,
    column: u32,
) -> Result<Option<String>, String> {
    let mut guard = state.session.lock().await;
    let Some(sess) = guard.as_mut() else {
        return Ok(None);
    };
    let uri = sess.ensure_doc_loaded(rel_path).await?;
    let result = sess
        .request(
            "textDocument/hover",
            json!({
                "textDocument": { "uri": uri },
                "position": { "line": line.saturating_sub(1), "character": column.saturating_sub(1) }
            }),
        )
        .await?;

    let contents = &result["contents"];
    if contents.is_null() {
        return Ok(None);
    }
    if let Some(s) = contents.as_str() {
        return Ok(Some(s.to_string()));
    }
    if let Some(val) = contents.get("value").and_then(|v| v.as_str()) {
        return Ok(Some(val.to_string()));
    }
    if let Some(arr) = contents.as_array() {
        let joined: Vec<String> = arr
            .iter()
            .filter_map(|x| {
                x.as_str()
                    .map(|s| s.to_string())
                    .or_else(|| x.get("value").and_then(|v| v.as_str()).map(|s| s.to_string()))
            })
            .collect();
        if !joined.is_empty() {
            return Ok(Some(joined.join("\n\n")));
        }
    }
    Ok(None)
}

pub async fn completion(
    state: &LspState,
    rel_path: &str,
    line: u32,
    column: u32,
) -> Result<Vec<LspCompletionItem>, String> {
    let mut guard = state.session.lock().await;
    let Some(sess) = guard.as_mut() else {
        return Ok(Vec::new());
    };
    let uri = sess.ensure_doc_loaded(rel_path).await?;
    let result = sess
        .request(
            "textDocument/completion",
            json!({
                "textDocument": { "uri": uri },
                "position": { "line": line.saturating_sub(1), "character": column.saturating_sub(1) }
            }),
        )
        .await?;

    let raw_items = if let Some(arr) = result.as_array() {
        arr.clone()
    } else if let Some(arr) = result.get("items").and_then(|v| v.as_array()) {
        arr.clone()
    } else {
        Vec::new()
    };

    let mut items = Vec::new();
    for item in raw_items.into_iter().take(60) {
        let Some(label) = item.get("label").and_then(|v| v.as_str()) else {
            continue;
        };
        let insert_text = item
            .get("textEdit")
            .and_then(|te| te.get("newText"))
            .and_then(|v| v.as_str())
            .or_else(|| item.get("insertText").and_then(|v| v.as_str()))
            .unwrap_or(label)
            .to_string();
        let detail = item
            .get("detail")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let documentation = item
            .get("documentation")
            .and_then(|d| d.as_str().or_else(|| d.get("value").and_then(|v| v.as_str())))
            .unwrap_or("")
            .to_string();

        items.push(LspCompletionItem {
            label: label.to_string(),
            insert_text,
            detail,
            documentation,
        });
    }

    Ok(items)
}

/// Applies cross-file `textDocument/rename` edits returned by `texlab` atomically to disk.
pub async fn rename_symbol(
    state: &LspState,
    project_root: &str,
    rel_path: &str,
    line: u32,
    column: u32,
    new_name: &str,
) -> Result<LspRenameResult, String> {
    if new_name.trim().is_empty() {
        return Err("新名称不能为空".to_string());
    }
    let mut guard = state.session.lock().await;
    let sess = guard
        .as_mut()
        .ok_or_else(|| "texlab 尚未启动".to_string())?;
    let uri = sess.ensure_doc_loaded(rel_path).await?;

    let result = sess
        .request(
            "textDocument/rename",
            json!({
                "textDocument": { "uri": uri },
                "position": { "line": line.saturating_sub(1), "character": column.saturating_sub(1) },
                "newName": new_name.trim()
            }),
        )
        .await?;

    let changes = result
        .get("changes")
        .and_then(|v| v.as_object())
        .ok_or_else(|| "光标位置不支持重命名（请将光标置于 \\label、\\ref 或 \\cite 符号上）".to_string())?;

    let root = Path::new(project_root);
    let mut modified_files = Vec::new();
    let mut total_edits = 0usize;

    for (file_uri, edits_val) in changes {
        let Some(rel) = uri_to_rel_path(root, file_uri) else {
            continue;
        };
        let Some(edits_arr) = edits_val.as_array() else {
            continue;
        };
        let content = read_text_file(project_root, &rel)?;
        let updated = apply_lsp_text_edits(&content, edits_arr);
        write_text_file(project_root, &rel, &updated)?;
        let _ = sess.sync_doc(&rel, &updated).await;
        modified_files.push(rel);
        total_edits += edits_arr.len();
    }

    Ok(LspRenameResult {
        modified_files,
        total_edits,
    })
}

fn line_col_to_byte_offset(text: &str, line: usize, col_utf16: usize) -> usize {
    let mut cur_line = 0usize;
    let mut offset = 0usize;
    for chunk in text.split_inclusive('\n') {
        if cur_line == line {
            let mut utf16_count = 0usize;
            for (byte_idx, ch) in chunk.char_indices() {
                if utf16_count >= col_utf16 {
                    return offset + byte_idx;
                }
                utf16_count += ch.len_utf16();
            }
            return offset + chunk.trim_end_matches('\n').len();
        }
        offset += chunk.len();
        cur_line += 1;
    }
    text.len()
}

fn apply_lsp_text_edits(original: &str, edits: &[Value]) -> String {
    let mut parsed: Vec<(usize, usize, String)> = edits
        .iter()
        .filter_map(|e| {
            let start_line = e["range"]["start"]["line"].as_u64()? as usize;
            let start_col = e["range"]["start"]["character"].as_u64()? as usize;
            let end_line = e["range"]["end"]["line"].as_u64()? as usize;
            let end_col = e["range"]["end"]["character"].as_u64()? as usize;
            let new_text = e["newText"].as_str()?.to_string();
            let start = line_col_to_byte_offset(original, start_line, start_col);
            let end = line_col_to_byte_offset(original, end_line, end_col);
            Some((start, end, new_text))
        })
        .collect();

    // Apply in reverse byte order so earlier offsets remain valid
    parsed.sort_by(|a, b| b.0.cmp(&a.0));
    let mut out = original.to_string();
    for (start, end, new_text) in parsed {
        if start <= end && end <= out.len() {
            out.replace_range(start..end, &new_text);
        }
    }
    out
}

#[cfg(test)]
pub fn texlab_hint_path() -> Option<std::path::PathBuf> {
    detect_texlab_binary()
}
