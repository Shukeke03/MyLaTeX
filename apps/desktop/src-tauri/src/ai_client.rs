use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::tex_runtime::app_support_root;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    pub active_provider: String, // "openai" | "gemini"
    pub openai_api_key: String,
    pub openai_base_url: String,
    pub openai_model: String,
    #[serde(default)]
    pub openai_fast_mode: bool, // Native Codex Fast toggle -> service_tier: "priority" when true
    #[serde(default = "default_auto")]
    pub openai_reasoning_effort: String, // "auto" | "low" | "medium" | "high" | "xhigh"
    pub gemini_api_key: String,
    pub gemini_base_url: String,
    pub gemini_model: String,
    #[serde(default = "default_auto")]
    pub gemini_thinking_level: String, // "auto" | "minimal" | "low" | "medium" | "high"
    #[serde(default = "default_temp")]
    pub temperature: f32,
}

fn default_temp() -> f32 {
    0.3
}

fn default_auto() -> String {
    "auto".to_string()
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            active_provider: "gemini".to_string(),
            openai_api_key: String::new(),
            openai_base_url: "https://api.openai.com/v1".to_string(),
            openai_model: String::new(),
            openai_fast_mode: false,
            openai_reasoning_effort: "auto".to_string(),
            gemini_api_key: String::new(),
            gemini_base_url: "https://generativelanguage.googleapis.com/v1beta".to_string(),
            gemini_model: String::new(),
            gemini_thinking_level: "auto".to_string(),
            temperature: 0.3,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelOption {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub messages: Vec<AiChatMessage>,
    pub context_file: Option<String>,
    pub context_selection: Option<String>,
    pub context_document: Option<String>,
    pub provider_override: Option<String>,
    pub model_override: Option<String>,
    pub openai_fast_mode_override: Option<bool>,
    pub openai_reasoning_effort_override: Option<String>,
    pub gemini_thinking_level_override: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatResponse {
    pub provider: String,
    pub model: String,
    pub fast_mode: bool,
    pub content: String,
    pub usage_tokens: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub provider: String,
    pub latency_ms: u64,
    pub message: String,
}

fn config_path() -> PathBuf {
    app_support_root().join("ai-config.json")
}

fn normalize_openai_effort(val: &str) -> String {
    match val.trim().to_lowercase().as_str() {
        "low" => "low".to_string(),
        "medium" => "medium".to_string(),
        "high" => "high".to_string(),
        "xhigh" => "xhigh".to_string(),
        _ => "auto".to_string(),
    }
}

fn normalize_gemini_thinking(val: &str) -> String {
    match val.trim().to_lowercase().as_str() {
        "minimal" | "off" => "minimal".to_string(),
        "low" => "low".to_string(),
        "medium" => "medium".to_string(),
        "high" => "high".to_string(),
        _ => "auto".to_string(),
    }
}

pub fn load_ai_config() -> AiConfig {
    let p = config_path();
    let Ok(raw) = fs::read_to_string(p) else {
        return AiConfig::default();
    };
    let mut cfg = serde_json::from_str::<AiConfig>(&raw).unwrap_or_default();
    cfg.openai_reasoning_effort = normalize_openai_effort(&cfg.openai_reasoning_effort);
    cfg.gemini_thinking_level = normalize_gemini_thinking(&cfg.gemini_thinking_level);
    cfg
}

pub fn save_ai_config(mut cfg: AiConfig) -> Result<AiConfig, String> {
    cfg.openai_base_url = cfg.openai_base_url.trim().trim_end_matches('/').to_string();
    if cfg.openai_base_url.is_empty() {
        cfg.openai_base_url = "https://api.openai.com/v1".to_string();
    }
    cfg.gemini_base_url = cfg.gemini_base_url.trim().trim_end_matches('/').to_string();
    if cfg.gemini_base_url.is_empty() {
        cfg.gemini_base_url = "https://generativelanguage.googleapis.com/v1beta".to_string();
    }
    cfg.openai_api_key = cfg.openai_api_key.trim().to_string();
    cfg.gemini_api_key = cfg.gemini_api_key.trim().to_string();
    cfg.openai_model = cfg.openai_model.trim().to_string();
    cfg.gemini_model = cfg.gemini_model.trim().trim_start_matches("models/").to_string();
    cfg.openai_reasoning_effort = normalize_openai_effort(&cfg.openai_reasoning_effort);
    cfg.gemini_thinking_level = normalize_gemini_thinking(&cfg.gemini_thinking_level);
    if cfg.active_provider != "openai" && cfg.active_provider != "gemini" {
        cfg.active_provider = "gemini".to_string();
    }
    cfg.temperature = cfg.temperature.clamp(0.0, 1.5);

    let root = app_support_root();
    fs::create_dir_all(&root).map_err(|e| format!("创建配置目录失败: {}", e))?;
    let path = config_path();
    let serialized =
        serde_json::to_string_pretty(&cfg).map_err(|e| format!("序列化 AI 配置失败: {}", e))?;
    fs::write(&path, serialized).map_err(|e| format!("写入 AI 配置失败: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }

    Ok(cfg)
}

fn build_http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(90))
        .connect_timeout(Duration::from_secs(15))
        .user_agent("MyLaTeX-Desktop/0.1")
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {}", e))
}

fn resolve_effective_model(cfg: &AiConfig, provider: &str, override_model: Option<&str>) -> String {
    if let Some(m) = override_model {
        let cleaned = m.trim().trim_start_matches("models/");
        if !cleaned.is_empty() {
            return cleaned.to_string();
        }
    }
    if provider == "openai" {
        if cfg.openai_model.trim().is_empty() {
            "gpt-4o-mini".to_string()
        } else {
            cfg.openai_model.trim().to_string()
        }
    } else if cfg.gemini_model.trim().is_empty() {
        "gemini-2.5-flash".to_string()
    } else {
        cfg.gemini_model.trim().trim_start_matches("models/").to_string()
    }
}

fn is_openai_reasoning_model(model: &str) -> bool {
    let lower = model.to_lowercase();
    lower.starts_with("o1")
        || lower.starts_with("o3")
        || lower.starts_with("o4")
        || lower.starts_with("gpt-5")
        || lower.contains("codex")
}

fn is_openai_chat_candidate(id: &str) -> bool {
    let lower = id.to_lowercase();
    let excluded = [
        "embedding",
        "whisper",
        "tts",
        "dall-e",
        "moderation",
        "babbage",
        "davinci",
        "realtime",
        "transcribe",
        "sora",
        "image-",
        "gpt-image",
        "audio",
        "search-preview",
        "computer-use",
    ];
    if excluded.iter().any(|bad| lower.contains(bad)) {
        return false;
    }
    true
}

fn openai_model_rank(id: &str) -> u8 {
    let lower = id.to_lowercase();
    if lower.starts_with("gpt-5") || lower.contains("codex") {
        0
    } else if lower.starts_with("o4") || lower.starts_with("o3") || lower.starts_with("o1") {
        1
    } else if lower.starts_with("gpt-4.1") || lower.starts_with("gpt-4o") {
        2
    } else if lower.starts_with("gpt-") {
        3
    } else {
        4
    }
}

pub async fn fetch_ai_models(cfg: AiConfig, provider: String) -> Result<Vec<AiModelOption>, String> {
    let client = build_http_client()?;

    if provider == "openai" {
        let key = cfg.openai_api_key.trim();
        if key.is_empty() {
            return Err("尚未填写 OpenAI API Key".to_string());
        }
        let base = if cfg.openai_base_url.trim().is_empty() {
            "https://api.openai.com/v1"
        } else {
            cfg.openai_base_url.trim().trim_end_matches('/')
        };
        let endpoint = format!("{}/models", base);
        let resp = client
            .get(&endpoint)
            .header("Authorization", format!("Bearer {}", key))
            .send()
            .await
            .map_err(|e| format!("拉取 OpenAI 模型列表失败: {}", e))?;

        let status = resp.status();
        let body = resp
            .text()
            .await
            .map_err(|e| format!("读取 OpenAI 模型列表响应失败: {}", e))?;
        if !status.is_success() {
            let err_msg = serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|v| v["error"]["message"].as_str().map(|s| s.to_string()))
                .unwrap_or(body);
            return Err(format!("获取 OpenAI 模型失败 ({}): {}", status.as_u16(), err_msg));
        }

        let parsed: Value =
            serde_json::from_str(&body).map_err(|e| format!("解析 OpenAI 模型列表失败: {}", e))?;
        let arr = parsed["data"]
            .as_array()
            .ok_or_else(|| "OpenAI 模型列表格式异常".to_string())?;

        let mut items: Vec<(u8, i64, String)> = arr
            .iter()
            .filter_map(|item| {
                let id = item["id"].as_str()?.trim().to_string();
                if id.is_empty() || !is_openai_chat_candidate(&id) {
                    return None;
                }
                let created = item["created"].as_i64().unwrap_or(0);
                Some((openai_model_rank(&id), created, id))
            })
            .collect();

        items.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| b.1.cmp(&a.1)).then_with(|| a.2.cmp(&b.2)));
        items.dedup_by(|a, b| a.2 == b.2);

        return Ok(items
            .into_iter()
            .map(|(_, _, id)| AiModelOption {
                label: id.clone(),
                id,
            })
            .collect());
    }

    // Google AI Studio (Gemini) GET /models
    let key = cfg.gemini_api_key.trim();
    if key.is_empty() {
        return Err("尚未填写 Google AI Studio API Key".to_string());
    }
    let base = if cfg.gemini_base_url.trim().is_empty() {
        "https://generativelanguage.googleapis.com/v1beta"
    } else {
        cfg.gemini_base_url.trim().trim_end_matches('/')
    };
    let endpoint = format!("{}/models?pageSize=200", base);
    let resp = client
        .get(&endpoint)
        .header("x-goog-api-key", key)
        .send()
        .await
        .map_err(|e| format!("拉取 Google AI Studio 模型列表失败: {}", e))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("读取 Gemini 模型列表响应失败: {}", e))?;
    if !status.is_success() {
        let err_msg = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|v| v["error"]["message"].as_str().map(|s| s.to_string()))
            .unwrap_or(body);
        return Err(format!(
            "获取 Google AI Studio 模型失败 ({}): {}",
            status.as_u16(),
            err_msg
        ));
    }

    let parsed: Value =
        serde_json::from_str(&body).map_err(|e| format!("解析 Gemini 模型列表失败: {}", e))?;
    let arr = parsed["models"]
        .as_array()
        .ok_or_else(|| "Gemini 模型列表格式异常".to_string())?;

    let mut out: Vec<AiModelOption> = arr
        .iter()
        .filter_map(|item| {
            let methods = item["supportedGenerationMethods"].as_array()?;
            let supports_gen = methods
                .iter()
                .any(|m| m.as_str() == Some("generateContent"));
            if !supports_gen {
                return None;
            }
            let raw_name = item["name"].as_str()?;
            let id = raw_name.trim_start_matches("models/").to_string();
            let lower = id.to_lowercase();
            if lower.contains("embedding")
                || lower.contains("imagen")
                || lower.contains("veo")
                || lower.contains("aqa")
                || lower.contains("tts")
                || lower.contains("robotics")
                || lower.contains("computer-use")
            {
                return None;
            }
            let label = item["displayName"]
                .as_str()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| id.clone());
            Some(AiModelOption { id, label })
        })
        .collect();

    // Put flagship Gemini models first (newest descending)
    out.sort_by(|a, b| {
        let a_gem = a.id.starts_with("gemini-");
        let b_gem = b.id.starts_with("gemini-");
        b_gem.cmp(&a_gem).then_with(|| b.id.cmp(&a.id))
    });
    out.dedup_by(|a, b| a.id == b.id);

    Ok(out)
}

fn build_system_prompt(req: &AiChatRequest) -> String {
    let mut sys = String::from(
        "You are an expert LaTeX academic writing and debugging assistant embedded in MyLaTeX IDE. \
Be concise, direct, and accurate. Respond in the user's language (default Chinese). \
When rewriting, polishing, translating, generating formulas, or fixing LaTeX errors: \
1) Strictly preserve valid LaTeX commands, citations (\\cite{...}), labels (\\label{...}), cross-references (\\ref{...}, \\eqref{...}), and math expressions. \
2) Put any LaTeX snippet meant to be applied to the editor inside a fenced ```latex ... ``` code block so the user can apply or insert it in one click.",
    );

    if let Some(ref file) = req.context_file {
        sys.push_str(&format!("\n\nActive file: {}", file));
    }
    if let Some(ref sel) = req.context_selection {
        if !sel.trim().is_empty() {
            sys.push_str(&format!(
                "\n\nCurrently selected LaTeX text in editor:\n```latex\n{}\n```",
                sel
            ));
        }
    } else if let Some(ref doc) = req.context_document {
        if !doc.trim().is_empty() {
            let excerpt: String = doc.chars().take(4000).collect();
            sys.push_str(&format!(
                "\n\nActive file context excerpt:\n```latex\n{}\n```",
                excerpt
            ));
        }
    }
    sys
}

fn build_openai_payload(
    model: &str,
    system_prompt: &str,
    messages: &[AiChatMessage],
    temperature: f32,
    fast_mode: bool,
    reasoning_effort: &str,
) -> Value {
    let is_reasoning = is_openai_reasoning_model(model);
    let has_effort = matches!(reasoning_effort, "low" | "medium" | "high" | "xhigh");

    let mut api_msgs = vec![json!({
        "role": if is_reasoning { "developer" } else { "system" },
        "content": system_prompt
    })];
    for m in messages {
        api_msgs.push(json!({
            "role": if m.role == "assistant" { "assistant" } else { "user" },
            "content": m.content
        }));
    }

    let mut payload = json!({
        "model": model,
        "messages": api_msgs
    });
    if !is_reasoning && !has_effort {
        payload["temperature"] = json!(temperature);
    }
    if fast_mode {
        payload["service_tier"] = json!("priority");
    }
    if has_effort {
        payload["reasoning_effort"] = json!(reasoning_effort);
    }
    payload
}

async fn send_openai_raw(
    client: &Client,
    endpoint: &str,
    api_key: &str,
    payload: &Value,
) -> Result<(u16, String), String> {
    let resp = client
        .post(endpoint)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(payload)
        .send()
        .await
        .map_err(|e| format!("连接 OpenAI API 失败: {}", e))?;

    let status = resp.status().as_u16();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("读取 OpenAI 响应失败: {}", e))?;
    Ok((status, body_text))
}

async fn call_openai_chat(
    client: &Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    system_prompt: &str,
    messages: &[AiChatMessage],
    temperature: f32,
    fast_mode: bool,
    reasoning_effort: &str,
) -> Result<(String, Option<u64>, bool), String> {
    if api_key.trim().is_empty() {
        return Err("尚未填写 OpenAI API Key，请点击右上角设置图标配置。".to_string());
    }

    let endpoint = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let mut payload = build_openai_payload(
        model,
        system_prompt,
        messages,
        temperature,
        fast_mode,
        reasoning_effort,
    );

    let (mut status, mut body_text) = send_openai_raw(client, &endpoint, api_key, &payload).await?;

    // Graceful compatibility retry if a model or third-party OpenAI proxy rejects optional tier/effort/temperature
    if status == 400 {
        let lower = body_text.to_lowercase();
        let mut modified = false;
        if (lower.contains("service_tier") || lower.contains("priority"))
            && payload.get("service_tier").is_some()
        {
            if let Some(obj) = payload.as_object_mut() {
                obj.remove("service_tier");
                modified = true;
            }
        }
        if lower.contains("reasoning_effort") && payload.get("reasoning_effort").is_some() {
            if let Some(obj) = payload.as_object_mut() {
                obj.remove("reasoning_effort");
                modified = true;
            }
        }
        if lower.contains("temperature") && payload.get("temperature").is_some() {
            if let Some(obj) = payload.as_object_mut() {
                obj.remove("temperature");
                modified = true;
            }
        }
        if modified {
            let (retry_status, retry_body) =
                send_openai_raw(client, &endpoint, api_key, &payload).await?;
            status = retry_status;
            body_text = retry_body;
        }
    }

    if !(200..300).contains(&status) {
        let err_msg = serde_json::from_str::<Value>(&body_text)
            .ok()
            .and_then(|v| v["error"]["message"].as_str().map(|s| s.to_string()))
            .unwrap_or(body_text);
        return Err(format!("OpenAI API 错误 ({}): {}", status, err_msg));
    }

    let json_val: Value =
        serde_json::from_str(&body_text).map_err(|e| format!("解析 OpenAI 响应失败: {}", e))?;
    let content = json_val["choices"][0]["message"]["content"]
        .as_str()
        .ok_or_else(|| "OpenAI 返回内容为空".to_string())?
        .to_string();
    let tokens = json_val["usage"]["total_tokens"].as_u64();
    let used_fast = payload.get("service_tier").is_some()
        || json_val["service_tier"].as_str() == Some("priority");

    Ok((content, tokens, used_fast))
}

fn build_gemini_payload(
    model: &str,
    system_prompt: &str,
    messages: &[AiChatMessage],
    temperature: f32,
    thinking_level: &str,
) -> Value {
    let contents: Vec<Value> = messages
        .iter()
        .map(|m| {
            json!({
                "role": if m.role == "assistant" { "model" } else { "user" },
                "parts": [{ "text": m.content }]
            })
        })
        .collect();

    let mut gen_cfg = json!({
        "temperature": temperature
    });

    if matches!(thinking_level, "minimal" | "low" | "medium" | "high") {
        let lower = model.to_lowercase();
        if lower.contains("2.5") {
            let budget = match thinking_level {
                "minimal" => 0,
                "low" => 1024,
                "medium" => 4096,
                "high" => 12288,
                _ => -1,
            };
            gen_cfg["thinkingConfig"] = json!({ "thinkingBudget": budget });
        } else if !lower.contains("1.5") && !lower.contains("2.0") {
            gen_cfg["thinkingConfig"] = json!({ "thinkingLevel": thinking_level });
        }
    }

    json!({
        "systemInstruction": {
            "parts": [{ "text": system_prompt }]
        },
        "contents": contents,
        "generationConfig": gen_cfg
    })
}

async fn send_gemini_raw(
    client: &Client,
    endpoint: &str,
    api_key: &str,
    payload: &Value,
) -> Result<(u16, String), String> {
    let resp = client
        .post(endpoint)
        .header("x-goog-api-key", api_key)
        .header("Content-Type", "application/json")
        .json(payload)
        .send()
        .await
        .map_err(|e| format!("连接 Google AI Studio API 失败: {}", e))?;

    let status = resp.status().as_u16();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("读取 Gemini 响应失败: {}", e))?;
    Ok((status, body_text))
}

async fn call_gemini_chat(
    client: &Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    system_prompt: &str,
    messages: &[AiChatMessage],
    temperature: f32,
    thinking_level: &str,
) -> Result<(String, Option<u64>), String> {
    if api_key.trim().is_empty() {
        return Err("尚未填写 Google AI Studio API Key，请点击右上角设置图标配置。".to_string());
    }

    let endpoint = format!(
        "{}/models/{}:generateContent",
        base_url.trim_end_matches('/'),
        model
    );

    let mut payload =
        build_gemini_payload(model, system_prompt, messages, temperature, thinking_level);
    let (mut status, mut body_text) = send_gemini_raw(client, &endpoint, api_key, &payload).await?;

    // Retry cleanly without thinkingConfig if the chosen Gemini model doesn't support it
    if status == 400
        && body_text.to_lowercase().contains("thinking")
        && payload["generationConfig"].get("thinkingConfig").is_some()
    {
        if let Some(obj) = payload["generationConfig"].as_object_mut() {
            obj.remove("thinkingConfig");
        }
        let (retry_status, retry_body) =
            send_gemini_raw(client, &endpoint, api_key, &payload).await?;
        status = retry_status;
        body_text = retry_body;
    }

    if !(200..300).contains(&status) {
        let err_msg = serde_json::from_str::<Value>(&body_text)
            .ok()
            .and_then(|v| v["error"]["message"].as_str().map(|s| s.to_string()))
            .unwrap_or(body_text);
        return Err(format!("Google AI Studio API 错误 ({}): {}", status, err_msg));
    }

    let json_val: Value =
        serde_json::from_str(&body_text).map_err(|e| format!("解析 Gemini 响应失败: {}", e))?;

    let parts = json_val["candidates"][0]["content"]["parts"]
        .as_array()
        .ok_or_else(|| "Gemini 返回候选内容为空".to_string())?;

    let text = parts
        .iter()
        .filter(|p| p.get("thought").and_then(|b| b.as_bool()) != Some(true))
        .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
        .collect::<Vec<_>>()
        .join("");

    if text.trim().is_empty() {
        return Err("Gemini 返回文本为空".to_string());
    }

    let tokens = json_val["usageMetadata"]["totalTokenCount"].as_u64();
    Ok((text, tokens))
}

pub async fn run_ai_chat(req: AiChatRequest) -> Result<AiChatResponse, String> {
    if req.messages.is_empty() {
        return Err("请输入消息内容".to_string());
    }

    let cfg = load_ai_config();
    let provider = req
        .provider_override
        .clone()
        .filter(|s| s == "openai" || s == "gemini")
        .unwrap_or_else(|| cfg.active_provider.clone());
    let model = resolve_effective_model(&cfg, &provider, req.model_override.as_deref());
    let sys_prompt = build_system_prompt(&req);
    let client = build_http_client()?;

    if provider == "openai" {
        let fast_mode = req.openai_fast_mode_override.unwrap_or(cfg.openai_fast_mode);
        let effort = req
            .openai_reasoning_effort_override
            .as_deref()
            .map(normalize_openai_effort)
            .unwrap_or_else(|| cfg.openai_reasoning_effort.clone());

        let (content, usage_tokens, used_fast) = call_openai_chat(
            &client,
            &cfg.openai_base_url,
            &cfg.openai_api_key,
            &model,
            &sys_prompt,
            &req.messages,
            cfg.temperature,
            fast_mode,
            &effort,
        )
        .await?;

        Ok(AiChatResponse {
            provider,
            model,
            fast_mode: used_fast,
            content,
            usage_tokens,
        })
    } else {
        let thinking = req
            .gemini_thinking_level_override
            .as_deref()
            .map(normalize_gemini_thinking)
            .unwrap_or_else(|| cfg.gemini_thinking_level.clone());

        let (content, usage_tokens) = call_gemini_chat(
            &client,
            &cfg.gemini_base_url,
            &cfg.gemini_api_key,
            &model,
            &sys_prompt,
            &req.messages,
            cfg.temperature,
            &thinking,
        )
        .await?;

        Ok(AiChatResponse {
            provider,
            model,
            fast_mode: false,
            content,
            usage_tokens,
        })
    }
}

pub async fn test_ai_connection(cfg: AiConfig, provider: String) -> AiConnectionTestResult {
    let started = std::time::Instant::now();
    // First validate API Key & fetch live models so we can test with a real available model!
    let live_models = fetch_ai_models(cfg.clone(), provider.clone()).await;
    let first_live_model = live_models
        .as_ref()
        .ok()
        .and_then(|list| list.first())
        .map(|m| m.id.as_str());

    let model = if provider == "openai" && cfg.openai_model.trim().is_empty() {
        resolve_effective_model(&cfg, &provider, first_live_model)
    } else if provider == "gemini" && cfg.gemini_model.trim().is_empty() {
        resolve_effective_model(&cfg, &provider, first_live_model)
    } else {
        resolve_effective_model(&cfg, &provider, None)
    };

    let ping = vec![AiChatMessage {
        role: "user".to_string(),
        content: "Ping".to_string(),
    }];

    let Ok(client) = build_http_client() else {
        return AiConnectionTestResult {
            ok: false,
            provider,
            latency_ms: 0,
            message: "初始化 HTTP 客户端失败".to_string(),
        };
    };

    let res = if provider == "openai" {
        call_openai_chat(
            &client,
            &cfg.openai_base_url,
            &cfg.openai_api_key,
            &model,
            "Reply with exactly: OK",
            &ping,
            0.0,
            cfg.openai_fast_mode,
            &normalize_openai_effort(&cfg.openai_reasoning_effort),
        )
        .await
        .map(|(txt, _, _)| txt)
    } else {
        call_gemini_chat(
            &client,
            &cfg.gemini_base_url,
            &cfg.gemini_api_key,
            &model,
            "Reply with exactly: OK",
            &ping,
            0.0,
            "minimal",
        )
        .await
        .map(|(txt, _)| txt)
    };

    let latency_ms = started.elapsed().as_millis() as u64;
    match res {
        Ok(_) => {
            let count_hint = live_models
                .ok()
                .map(|m| format!(" · 可用 {} 个模型", m.len()))
                .unwrap_or_default();
            AiConnectionTestResult {
                ok: true,
                provider,
                latency_ms,
                message: format!("连接成功 ({}ms){}", latency_ms, count_hint),
            }
        }
        Err(err) => AiConnectionTestResult {
            ok: false,
            provider,
            latency_ms,
            message: err,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_system_prompt_with_selection_context() {
        let req = AiChatRequest {
            messages: vec![AiChatMessage {
                role: "user".to_string(),
                content: "请润色".to_string(),
            }],
            context_file: Some("main.tex".to_string()),
            context_selection: Some("We propose a method.".to_string()),
            context_document: None,
            provider_override: None,
            model_override: None,
            openai_fast_mode_override: None,
            openai_reasoning_effort_override: None,
            gemini_thinking_level_override: None,
        };
        let sys = build_system_prompt(&req);
        assert!(sys.contains("main.tex"));
        assert!(sys.contains("We propose a method."));
    }

    #[test]
    fn openai_payload_supports_fast_mode_and_reasoning_effort() {
        let msgs = vec![AiChatMessage {
            role: "user".to_string(),
            content: "Polish abstract".to_string(),
        }];
        let p = build_openai_payload("gpt-5", "sys", &msgs, 0.3, true, "high");
        assert_eq!(p["service_tier"], "priority");
        assert_eq!(p["reasoning_effort"], "high");
        assert!(p.get("temperature").is_none());
        assert_eq!(p["messages"][0]["role"], "developer");

        let p_std = build_openai_payload("gpt-4o", "sys", &msgs, 0.3, false, "auto");
        assert!(p_std.get("service_tier").is_none());
        assert!(p_std.get("reasoning_effort").is_none());
        assert!(p_std.get("temperature").is_some());
        assert_eq!(p_std["messages"][0]["role"], "system");
    }

    #[test]
    fn gemini_payload_maps_thinking_config_by_generation() {
        let msgs = vec![AiChatMessage {
            role: "user".to_string(),
            content: "Explain error".to_string(),
        }];
        let p25 = build_gemini_payload("gemini-2.5-flash", "sys", &msgs, 0.3, "minimal");
        assert_eq!(p25["generationConfig"]["thinkingConfig"]["thinkingBudget"], 0);

        let p3 = build_gemini_payload("gemini-3-pro-preview", "sys", &msgs, 0.3, "high");
        assert_eq!(
            p3["generationConfig"]["thinkingConfig"]["thinkingLevel"],
            "high"
        );
    }
}
