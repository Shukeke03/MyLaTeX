use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::tex_runtime::app_support_root;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSnippet {
    pub trigger: String,
    pub label: String,
    pub description: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginTransformRule {
    pub name: String,
    pub pattern: String,
    pub replacement: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserPluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub enabled: bool,
    pub builtin: bool,
    #[serde(default)]
    pub snippets: Vec<PluginSnippet>,
    #[serde(default)]
    pub transforms: Vec<PluginTransformRule>,
}

fn plugins_dir() -> PathBuf {
    app_support_root().join("plugins")
}

fn builtin_plugins() -> Vec<UserPluginManifest> {
    vec![
        UserPluginManifest {
            id: "builtin-top-venue-macros".to_string(),
            name: "顶会论文快捷宏包 (IEEE / NeurIPS / ICLR)".to_string(),
            version: "1.0.0".to_string(),
            author: "MyLaTeX Team".to_string(),
            description: "提供定理、证明、伪代码算法块、双栏跨页图与精炼段落引导宏补全。".to_string(),
            enabled: true,
            builtin: true,
            snippets: vec![
                PluginSnippet {
                    trigger: "\\thm".to_string(),
                    label: "Theorem 定理环境".to_string(),
                    description: "插入带标签的标准定理块".to_string(),
                    body: "\\begin{theorem}\\label{thm:main}\n  For any $x \\in \\mathbb{R}^d$, we have...\n\\end{theorem}".to_string(),
                },
                PluginSnippet {
                    trigger: "\\prf".to_string(),
                    label: "Proof 证明环境".to_string(),
                    description: "插入标准证明块".to_string(),
                    body: "\\begin{proof}\n  By induction on $n$, ...\n\\end{proof}".to_string(),
                },
                PluginSnippet {
                    trigger: "\\alg".to_string(),
                    label: "Algorithm 伪代码框架".to_string(),
                    description: "插入 algorithm2e / algorithmic 伪代码块".to_string(),
                    body: "\\begin{algorithm}[t]\n  \\caption{Proposed Training Procedure}\n  \\label{alg:train}\n  \\KwIn{Dataset $\\mathcal{D}$, learning rate $\\eta$}\n  \\KwOut{Trained parameters $\\theta^*$}\n  Initialize $\\theta_0$ randomly\\;\n  \\For{$t = 1$ \\KwTo $T$}{\n    Compute gradient $g_t = \\nabla_\\theta \\mathcal{L}(\\theta_{t-1})$\\;\n    Update $\\theta_t \\leftarrow \\theta_{t-1} - \\eta g_t$\\;\n  }\n\\end{algorithm}".to_string(),
                },
                PluginSnippet {
                    trigger: "\\fig2".to_string(),
                    label: "双栏跨页宽图 (figure*)".to_string(),
                    description: "插入跨栏宽图浮动体".to_string(),
                    body: "\\begin{figure*}[t]\n  \\centering\n  \\includegraphics[width=0.92\\textwidth]{figures/overview.pdf}\n  \\caption{Overall architecture of our method.}\n  \\label{fig:overview}\n\\end{figure*}".to_string(),
                },
            ],
            transforms: vec![],
        },
        UserPluginManifest {
            id: "builtin-zh-thesis-kit".to_string(),
            name: "中文硕博学位论文助手".to_string(),
            version: "1.0.0".to_string(),
            author: "MyLaTeX Team".to_string(),
            description: "内置中英文摘要块、三线实验对比表、致谢段与中文标点规范化转换规则。".to_string(),
            enabled: true,
            builtin: true,
            snippets: vec![
                PluginSnippet {
                    trigger: "\\zhabstract".to_string(),
                    label: "中英文摘要与关键词模板".to_string(),
                    description: "快速插入规范中文摘要与关键词".to_string(),
                    body: "\\begin{abstract}\n  本文针对……问题，提出了……方法。实验结果表明，所提方法在公开基准上显著优于现有基线。\n\n  \\noindent\\textbf{关键词：} 深度学习；离线排版；科学计算\n\\end{abstract}".to_string(),
                },
                PluginSnippet {
                    trigger: "\\zhack".to_string(),
                    label: "论文致谢模板".to_string(),
                    description: "插入学位论文致谢章节".to_string(),
                    body: "\\section*{致谢}\n衷心感谢导师在本研究过程中的悉心指导与宝贵建议，同时感谢实验室同门的支持与帮助。".to_string(),
                },
            ],
            transforms: vec![PluginTransformRule {
                name: "规范化中文引号与多余空格".to_string(),
                pattern: r"[ \t]+$".to_string(),
                replacement: "".to_string(),
            }],
        },
        UserPluginManifest {
            id: "builtin-latex-formatter".to_string(),
            name: "LaTeX 源码智能缩进与清理器".to_string(),
            version: "1.0.0".to_string(),
            author: "MyLaTeX Team".to_string(),
            description: "自动清理行尾空白、合并多余空行，保持源码与 Overleaf 一致的整洁风格。".to_string(),
            enabled: true,
            builtin: true,
            snippets: vec![],
            transforms: vec![
                PluginTransformRule {
                    name: "清除行尾多余空格".to_string(),
                    pattern: r"(?m)[ \t]+$".to_string(),
                    replacement: "".to_string(),
                },
                PluginTransformRule {
                    name: "压缩连续 3 行以上空行为 2 行".to_string(),
                    pattern: r"\n{4,}".to_string(),
                    replacement: "\n\n\n".to_string(),
                },
            ],
        },
    ]
}

fn state_path() -> PathBuf {
    plugins_dir().join("builtin-state.json")
}

fn load_builtin_toggles() -> std::collections::HashMap<String, bool> {
    let Ok(raw) = fs::read_to_string(state_path()) else {
        return std::collections::HashMap::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn list_plugins() -> Vec<UserPluginManifest> {
    let toggles = load_builtin_toggles();
    let mut out: Vec<UserPluginManifest> = builtin_plugins()
        .into_iter()
        .map(|mut p| {
            if let Some(en) = toggles.get(&p.id) {
                p.enabled = *en;
            }
            p
        })
        .collect();

    let dir = plugins_dir();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            if path.file_name().and_then(|s| s.to_str()) == Some("builtin-state.json") {
                continue;
            }
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(mut manifest) = serde_json::from_str::<UserPluginManifest>(&raw) {
                    manifest.builtin = false;
                    out.push(manifest);
                }
            }
        }
    }

    out
}

pub fn save_plugin(mut manifest: UserPluginManifest) -> Result<Vec<UserPluginManifest>, String> {
    let dir = plugins_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("创建插件目录失败: {}", e))?;

    if manifest.builtin {
        let mut toggles = load_builtin_toggles();
        toggles.insert(manifest.id.clone(), manifest.enabled);
        let json = serde_json::to_string_pretty(&toggles)
            .map_err(|e| format!("保存内置插件状态失败: {}", e))?;
        fs::write(state_path(), json).map_err(|e| format!("写入插件状态失败: {}", e))?;
        return Ok(list_plugins());
    }

    let safe_id: String = manifest
        .id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if safe_id.is_empty() {
        return Err("插件 ID 仅允许字母、数字、连字符和下划线".to_string());
    }
    manifest.id = safe_id.clone();
    manifest.builtin = false;

    let file = dir.join(format!("{}.json", safe_id));
    let json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("序列化插件失败: {}", e))?;
    fs::write(file, json).map_err(|e| format!("写入插件文件失败: {}", e))?;
    Ok(list_plugins())
}

pub fn delete_plugin(plugin_id: &str) -> Result<Vec<UserPluginManifest>, String> {
    let safe_id: String = plugin_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let file = plugins_dir().join(format!("{}.json", safe_id));
    if file.is_file() {
        fs::remove_file(file).map_err(|e| format!("删除插件失败: {}", e))?;
    }
    Ok(list_plugins())
}
