use std::collections::HashSet;
use std::path::Path;

use once_cell::sync::Lazy;
use regex::Regex;

use crate::models::{DiagnosticItem, DiagnosticSeverity};
use crate::package_resolver;

static FILE_LINE_ERR_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"^((?:[A-Za-z]:[/\\]|\./|/)?[^\s:]+\.(?:tex|sty|cls|bib|bbl|aux|def|clo)):(\d+):\s*(.+)$",
    )
    .unwrap()
});
static LINE_NUM_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^l\.(\d+)\s*(.*)$").unwrap());
static INPUT_LINE_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"on input line (\d+)").unwrap());
static BOX_LINE_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"at lines (\d+)--(\d+)|at line (\d+)").unwrap());
static MISSING_FILE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"File [`']([^'`]+)[`'] not found").unwrap());
static UNDEF_CITE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"Citation [`']([^'`]+)[`'] .* undefined").unwrap());
static UNDEF_REF_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"Reference [`']([^'`]+)[`'] .* undefined").unwrap());
static PACKAGE_WARN_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^(?:Package|Class)\s+([A-Za-z0-9_-]+)\s+Warning:\s*(.+)$").unwrap());
static PACKAGE_ERR_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^!\s*(?:Package|Class)\s+([A-Za-z0-9_-]+)\s+Error:\s*(.+)$").unwrap());
static BIBER_ERR_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^ERROR\s*-\s*(.+)$").unwrap());
static BIBER_WARN_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^WARN\s*-\s*(.+)$").unwrap());

fn normalize_rel_file(raw: &str, project_root: &Path) -> String {
    let normalized = raw.trim().replace('\\', "/");
    let trimmed = normalized.trim_start_matches("./");
    let root_norm = project_root
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_string();
    if let Some(stripped) = trimmed.strip_prefix(&root_norm) {
        return stripped.trim_start_matches('/').to_string();
    }
    if trimmed
        .to_lowercase()
        .starts_with(&format!("{}/", root_norm.to_lowercase()))
    {
        return trimmed[root_norm.len() + 1..].to_string();
    }
    trimmed.to_string()
}

fn generate_hint_and_pkg(message: &str, excerpt: &str) -> (Option<String>, Option<String>) {
    let combined = format!("{} {}", message, excerpt);

    if let Some(caps) = MISSING_FILE_RE.captures(&combined) {
        let missing = &caps[1];
        if let Some(found) = package_resolver::lookup_package_for_file(missing) {
            let desc_part = if found.description.is_empty() {
                String::new()
            } else {
                format!("（{}）", found.description)
            };
            return (
                Some(format!(
                    "离线宏包索引已精准定位：`{}` 属于 TeX Live 宏包 `{}`{}。可点击右侧“安装宏包”按钮，或挂载完整离线包 .texpack。",
                    missing, found.package_name, desc_part
                )),
                Some(found.package_name),
            );
        }
        if missing.ends_with(".sty") || missing.ends_with(".cls") {
            let pkg = missing.trim_end_matches(".sty").trim_end_matches(".cls").to_string();
            return (
                Some(format!(
                    "缺少宏包或模板文件 `{}`。请检查拼写，或确认已安装 `{}` 宏包。",
                    missing, pkg
                )),
                Some(pkg),
            );
        }
        return (
            Some(format!(
                "未找到文件 `{}`，请确认文件路径、扩展名及大小写是否正确。",
                missing
            )),
            None,
        );
    }

    if combined.contains("Undefined control sequence") {
        return (
            Some(
                "未定义的控制序列（命令）：请检查反斜杠命令拼写，或是否在导言区遗漏了对应的 \\usepackage{...}。"
                    .to_string(),
            ),
            None,
        );
    }

    if combined.contains("Missing $ inserted") {
        return (
            Some(
                "缺少数学模式符号 `$`：可能是在普通文本中直接写了下划线 `_`、上标 `^` 或数学命令（普通下划线请写成 `\\_`）。"
                    .to_string(),
            ),
            None,
        );
    }

    if combined.contains("Fatal fontspec error")
        || combined.contains("cannot be used with")
        || combined.contains("XeTeX is required")
        || combined.contains("LuaTeX is required")
    {
        return (
            Some(
                "当前模板需要现代 Unicode 字体引擎，请在顶部工具栏将编译器切换为 `XeLaTeX` 或 `LuaLaTeX` 后重新编译。"
                    .to_string(),
            ),
            None,
        );
    }

    if combined.contains("Misplaced alignment tab character &") {
        return (
            Some(
                "表格对齐符 `&` 位置错误：普通正文中的 `&` 需转义为 `\\&`；若在表格内，请检查是否超出了声明的列数。"
                    .to_string(),
            ),
            None,
        );
    }

    if combined.contains("LaTeX Error: Environment") && combined.contains("undefined") {
        return (
            Some(
                "未定义的环境名：请检查 \\begin{...} 拼写，或引入定义该环境的宏包（如 `amsmath`、`algorithm2e`、`listings`）。"
                    .to_string(),
            ),
            None,
        );
    }

    if combined.contains("ended by \\end{") {
        return (
            Some("环境嵌套不匹配：请检查 \\begin{...} 与 \\end{...} 是否成对闭合。".to_string()),
            None,
        );
    }

    if combined.contains("Runaway argument") {
        return (
            Some("参数未闭合：大括号 `{...}` 可能缺少配对的右括号 `}`。".to_string()),
            None,
        );
    }

    if let Some(caps) = UNDEF_CITE_RE.captures(&combined) {
        return (
            Some(format!(
                "未找到参考文献引用 `{}`：请检查 `.bib` 文件中是否存在该 key，或确认已声明 \\bibliography / \\addbibresource。",
                &caps[1]
            )),
            None,
        );
    }

    if let Some(caps) = UNDEF_REF_RE.captures(&combined) {
        return (
            Some(format!(
                "交叉引用标签 `{}` 未定义：请检查对应图表/公式/章节中的 \\label{{{}}} 是否拼写一致。",
                &caps[1], &caps[1]
            )),
            None,
        );
    }

    if combined.contains("shell escape") || combined.contains("must invoke LaTeX with the -shell-escape") {
        return (
            Some(
                "该宏包（如 `minted`/`svg`）需要调用外部程序，请在编译设置中勾选信任项目的 `shell-escape` 开关。"
                    .to_string(),
            ),
            None,
        );
    }

    (None, None)
}

fn is_new_log_record(line: &str) -> bool {
    line.is_empty()
        || FILE_LINE_ERR_RE.is_match(line)
        || line.starts_with("! ")
        || line.starts_with("LaTeX Warning:")
        || line.starts_with("LaTeX Font Warning:")
        || line.starts_with("Overfull \\hbox")
        || line.starts_with("Underfull \\hbox")
        || PACKAGE_WARN_RE.is_match(line)
        || BIBER_ERR_RE.is_match(line)
        || BIBER_WARN_RE.is_match(line)
}

/// Parses raw TeX/latexmk/BibTeX/Biber output into structured Overleaf-grade diagnostics.
pub fn parse_latex_log(
    raw_log: &str,
    project_root: &Path,
    default_main_file: &str,
) -> Vec<DiagnosticItem> {
    let lines: Vec<&str> = raw_log.lines().collect();
    let mut diagnostics: Vec<DiagnosticItem> = Vec::new();
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut current_file = default_main_file.to_string();

    let mut i = 0;
    while i < lines.len() {
        let line = lines[i].trim_end();

        // Track active source file loosely from TeX log parenthesis stack `(./path/to/file.tex`
        if let Some(idx) = line.find("(./") {
            let tail = &line[idx + 1..];
            if let Some(end) = tail.find(|c: char| c.is_whitespace() || c == ')') {
                let candidate = &tail[..end];
                if candidate.ends_with(".tex") {
                    current_file = normalize_rel_file(candidate, project_root);
                }
            }
        }

        // 1. `-file-line-error` format (highest accuracy!)
        if let Some(caps) = FILE_LINE_ERR_RE.captures(line) {
            let file = normalize_rel_file(&caps[1], project_root);
            let line_no = caps[2].parse::<u32>().ok();
            let message = caps[3].trim().to_string();
            let mut excerpt_lines = vec![line.to_string()];
            let mut lookahead = 1;
            while i + lookahead < lines.len() && lookahead <= 5 {
                let next = lines[i + lookahead].trim_end();
                if is_new_log_record(next) {
                    break;
                }
                excerpt_lines.push(next.to_string());
                lookahead += 1;
            }
            let excerpt = excerpt_lines.join("\n");
            let dedupe = format!("E:{}:{:?}:{}", file, line_no, message);
            if seen_keys.insert(dedupe) {
                let (hint, missing_package) = generate_hint_and_pkg(&message, &excerpt);
                diagnostics.push(DiagnosticItem {
                    id: format!("diag-{}", diagnostics.len() + 1),
                    severity: DiagnosticSeverity::Error,
                    file: Some(file),
                    line: line_no,
                    message,
                    raw_excerpt: excerpt,
                    hint,
                    category: "TeX".to_string(),
                    missing_package,
                    quick_fix: None,
                });
            }
            i += lookahead;
            continue;
        }

        // 2. Classic `! Package/Class Error` or `! LaTeX Error` or `! ...`
        if line.starts_with("! ") {
            let (category, message) = if let Some(caps) = PACKAGE_ERR_RE.captures(line) {
                (format!("Package {}", &caps[1]), caps[2].trim().to_string())
            } else {
                (
                    "TeX".to_string(),
                    line.trim_start_matches("! ").trim().to_string(),
                )
            };

            let mut excerpt_lines = vec![line.to_string()];
            let mut detected_line: Option<u32> = None;
            let mut lookahead = 1;
            while i + lookahead < lines.len() && lookahead <= 6 {
                let next = lines[i + lookahead].trim_end();
                if next.starts_with("! ") || FILE_LINE_ERR_RE.is_match(next) {
                    break;
                }
                if let Some(lcaps) = LINE_NUM_RE.captures(next) {
                    detected_line = lcaps[1].parse::<u32>().ok();
                } else if detected_line.is_none() {
                    if let Some(icaps) = INPUT_LINE_RE.captures(next) {
                        detected_line = icaps[1].parse::<u32>().ok();
                    }
                }
                if !next.is_empty() {
                    excerpt_lines.push(next.to_string());
                }
                lookahead += 1;
            }
            // Skip noise summary line if already caught via file-line-error
            if !message.contains("Emergency stop") && !message.contains("Fatal error occurred") {
                let excerpt = excerpt_lines.join("\n");
                let dedupe = format!("E:{}:{:?}:{}", current_file, detected_line, message);
                if seen_keys.insert(dedupe) {
                    let (hint, missing_package) = generate_hint_and_pkg(&message, &excerpt);
                    diagnostics.push(DiagnosticItem {
                        id: format!("diag-{}", diagnostics.len() + 1),
                        severity: DiagnosticSeverity::Error,
                        file: Some(current_file.clone()),
                        line: detected_line,
                        message,
                        raw_excerpt: excerpt,
                        hint,
                        category,
                        missing_package,
                        quick_fix: None,
                    });
                }
            }
            i += lookahead;
            continue;
        }

        // 3. Package / Class Warnings
        if let Some(caps) = PACKAGE_WARN_RE.captures(line) {
            let pkg = caps[1].to_string();
            let mut msg = caps[2].trim().to_string();
            let mut excerpt_lines = vec![line.to_string()];
            let mut lookahead = 1;
            let continuation_prefix = format!("({})", pkg);
            while i + lookahead < lines.len() && lookahead <= 4 {
                let next = lines[i + lookahead].trim_end();
                if next.starts_with(&continuation_prefix) {
                    let piece = next.trim_start_matches(&continuation_prefix).trim();
                    msg.push(' ');
                    msg.push_str(piece);
                    excerpt_lines.push(next.to_string());
                    lookahead += 1;
                } else {
                    break;
                }
            }
            let detected_line = INPUT_LINE_RE
                .captures(&msg)
                .and_then(|c| c[1].parse::<u32>().ok());
            let excerpt = excerpt_lines.join("\n");
            let dedupe = format!("W:{}:{:?}:{}", pkg, detected_line, msg);
            if seen_keys.insert(dedupe) {
                let (hint, missing_package) = generate_hint_and_pkg(&msg, &excerpt);
                diagnostics.push(DiagnosticItem {
                    id: format!("diag-{}", diagnostics.len() + 1),
                    severity: DiagnosticSeverity::Warning,
                    file: Some(current_file.clone()),
                    line: detected_line,
                    message: format!("[{}] {}", pkg, msg),
                    raw_excerpt: excerpt,
                    hint,
                    category: "Package".to_string(),
                    missing_package,
                    quick_fix: None,
                });
            }
            i += lookahead;
            continue;
        }

        // 4. LaTeX Warning / LaTeX Font Warning
        if line.starts_with("LaTeX Warning:") || line.starts_with("LaTeX Font Warning:") {
            let is_font = line.starts_with("LaTeX Font Warning:");
            let msg = line
                .trim_start_matches("LaTeX Font Warning:")
                .trim_start_matches("LaTeX Warning:")
                .trim()
                .to_string();
            // Skip redundant global "There were undefined references" summary if individual warnings exist
            if !msg.starts_with("Label(s) may have changed") {
                let detected_line = INPUT_LINE_RE
                    .captures(&msg)
                    .and_then(|c| c[1].parse::<u32>().ok());
                let dedupe = format!("LW:{:?}:{}", detected_line, msg);
                if seen_keys.insert(dedupe) {
                    let (hint, missing_package) = generate_hint_and_pkg(&msg, line);
                    diagnostics.push(DiagnosticItem {
                        id: format!("diag-{}", diagnostics.len() + 1),
                        severity: DiagnosticSeverity::Warning,
                        file: Some(current_file.clone()),
                        line: detected_line,
                        message: msg,
                        raw_excerpt: line.to_string(),
                        hint,
                        category: if is_font { "Font" } else { "LaTeX" }.to_string(),
                        missing_package,
                        quick_fix: None,
                    });
                }
            }
            i += 1;
            continue;
        }

        // 5. Overfull / Underfull hbox warnings (cap noise if extreme, still useful)
        if line.starts_with("Overfull \\hbox") || line.starts_with("Underfull \\hbox") {
            let detected_line = BOX_LINE_RE
                .captures(line)
                .and_then(|c| c.get(1).or_else(|| c.get(3)))
                .and_then(|m| m.as_str().parse::<u32>().ok());
            let dedupe = format!("BOX:{}:{:?}:{}", current_file, detected_line, line);
            if seen_keys.insert(dedupe) {
                diagnostics.push(DiagnosticItem {
                    id: format!("diag-{}", diagnostics.len() + 1),
                    severity: DiagnosticSeverity::Info,
                    file: Some(current_file.clone()),
                    line: detected_line,
                    message: line.to_string(),
                    raw_excerpt: line.to_string(),
                    hint: Some("排版盒子溢出/过松：可适当调整断词、公式换行或表格宽度。".to_string()),
                    category: "Layout".to_string(),
                    missing_package: None,
                    quick_fix: None,
                });
            }
            i += 1;
            continue;
        }

        // 6. Biber / BibTeX errors & warnings
        if let Some(caps) = BIBER_ERR_RE.captures(line) {
            let msg = caps[1].trim().to_string();
            let dedupe = format!("BIBER_E:{}", msg);
            if seen_keys.insert(dedupe) {
                let (hint, missing_package) = generate_hint_and_pkg(&msg, line);
                diagnostics.push(DiagnosticItem {
                    id: format!("diag-{}", diagnostics.len() + 1),
                    severity: DiagnosticSeverity::Error,
                    file: None,
                    line: None,
                    message: format!("[Biber] {}", msg),
                    raw_excerpt: line.to_string(),
                    hint,
                    category: "Biber".to_string(),
                    missing_package,
                    quick_fix: None,
                });
            }
            i += 1;
            continue;
        }

        if let Some(caps) = BIBER_WARN_RE.captures(line) {
            let msg = caps[1].trim().to_string();
            let dedupe = format!("BIBER_W:{}", msg);
            if seen_keys.insert(dedupe) {
                diagnostics.push(DiagnosticItem {
                    id: format!("diag-{}", diagnostics.len() + 1),
                    severity: DiagnosticSeverity::Warning,
                    file: None,
                    line: None,
                    message: format!("[Biber] {}", msg),
                    raw_excerpt: line.to_string(),
                    hint: None,
                    category: "Biber".to_string(),
                    missing_package: None,
                    quick_fix: None,
                });
            }
            i += 1;
            continue;
        }

        i += 1;
    }

    // Sort: Errors first, then Warnings, then Info
    diagnostics.sort_by_key(|d| match d.severity {
        DiagnosticSeverity::Error => 0,
        DiagnosticSeverity::Warning => 1,
        DiagnosticSeverity::Info => 2,
    });

    diagnostics
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_file_line_error_and_hints() {
        let sample = r#"
(./main.tex
./main.tex:27: Undefined control sequence.
l.27 \unknowncmd
                {hello}
./chapters/intro.tex:12: LaTeX Error: File `nonexistent.sty' not found.
LaTeX Warning: Reference `fig:arch' on page 2 undefined on input line 44.
Overfull \hbox (12.3pt too wide) in paragraph at lines 51--55
"#;
        let diags = parse_latex_log(sample, Path::new("/tmp/proj"), "main.tex");
        assert_eq!(diags.len(), 4);
        assert_eq!(diags[0].severity, DiagnosticSeverity::Error);
        assert_eq!(diags[0].file.as_deref(), Some("main.tex"));
        assert_eq!(diags[0].line, Some(27));
        assert!(diags[0].hint.is_some());

        assert_eq!(diags[1].file.as_deref(), Some("chapters/intro.tex"));
        assert_eq!(diags[1].line, Some(12));
        assert!(diags[1].hint.as_deref().unwrap().contains("nonexistent.sty"));

        assert_eq!(diags[2].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[2].line, Some(44));

        assert_eq!(diags[3].severity, DiagnosticSeverity::Info);
        assert_eq!(diags[3].line, Some(51));
    }

    #[test]
    fn parses_windows_drive_letter_file_line_errors() {
        let sample = "C:/Users/Alice/paper/sections/intro.tex:18: Undefined control sequence.\n";
        let diags = parse_latex_log(sample, Path::new(r"C:\Users\Alice\paper"), "main.tex");
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].file.as_deref(), Some("sections/intro.tex"));
        assert_eq!(diags[0].line, Some(18));
    }
}
