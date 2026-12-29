use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use once_cell::sync::Lazy;
use regex::Regex;

use crate::models::{DiagnosticItem, DiagnosticQuickFix, DiagnosticSeverity};
use crate::tex_runtime::{apply_relocatable_tex_env, detect_tex_runtime, find_tool_in_dir};

static WORD_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b([A-Za-z]{2,24})\b").unwrap());
static UNTIED_REF_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"([A-Za-z0-9\u{4E00}-\u{9FFF}])\s+(\\(?:ref|eqref|cite|autoref)\{[^{}]+\})").unwrap());
static STRAIGHT_QUOTE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#""([^"\n]{2,60})""#).unwrap());

/// Curated offline high-frequency academic English typo dictionary (word -> correction)
const ACADEMIC_TYPOS: &[(&str, &str)] = &[
    ("teh", "the"),
    ("adn", "and"),
    ("taht", "that"),
    ("wiht", "with"),
    ("recieve", "receive"),
    ("recieved", "received"),
    ("seperate", "separate"),
    ("seperated", "separated"),
    ("occurence", "occurrence"),
    ("occurences", "occurrences"),
    ("occured", "occurred"),
    ("algorithmn", "algorithm"),
    ("algoritm", "algorithm"),
    ("experiement", "experiment"),
    ("experiements", "experiments"),
    ("performace", "performance"),
    ("perfomance", "performance"),
    ("paramter", "parameter"),
    ("paramters", "parameters"),
    ("architecure", "architecture"),
    ("architechture", "architecture"),
    ("implmentation", "implementation"),
    ("implementaion", "implementation"),
    ("evalution", "evaluation"),
    ("comparision", "comparison"),
    ("signficant", "significant"),
    ("significanly", "significantly"),
    ("efficent", "efficient"),
    ("efficency", "efficiency"),
    ("acuracy", "accuracy"),
    ("accurcy", "accuracy"),
    ("optmization", "optimization"),
    ("optimizaton", "optimization"),
    ("distibution", "distribution"),
    ("represenation", "representation"),
    ("convergance", "convergence"),
    ("methdology", "methodology"),
    ("methodolgy", "methodology"),
    ("theoritical", "theoretical"),
    ("theorectical", "theoretical"),
    ("aproach", "approach"),
    ("proposeed", "proposed"),
    ("demonstrats", "demonstrates"),
    ("achive", "achieve"),
    ("achived", "achieved"),
    ("conculsion", "conclusion"),
    ("conclustion", "conclusion"),
    ("refernce", "reference"),
    ("refernces", "references"),
    ("abtract", "abstract"),
    ("introdution", "introduction"),
    ("exmaple", "example"),
    ("eqaution", "equation"),
    ("funtion", "function"),
    ("matirx", "matrix"),
    ("varible", "variable"),
    ("enviroment", "environment"),
    ("independant", "independent"),
    ("dependant", "dependent"),
    ("consistant", "consistent"),
    ("definately", "definitely"),
    ("neccessary", "necessary"),
    ("becuase", "because"),
    ("thier", "their"),
    ("whcih", "which"),
    ("hwere", "where"),
    ("modle", "model"),
    ("trianing", "training"),
    ("infrence", "inference"),
    ("benckmark", "benchmark"),
    ("datasest", "dataset"),
    ("anaylsis", "analysis"),
    ("anlysis", "analysis"),
];

fn chktex_chinese_hint(code: &str) -> Option<&'static str> {
    match code {
        "1" => Some("命令后接空格可能被 TeX 吞掉，建议写成 `\\cmd{}` 或 `\\cmd\\ `。"),
        "2" => Some("学术排版规范建议在 `\\ref` / `\\cite` 前使用不间断空格 `~`（防止行末孤立编号）。"),
        "3" => Some("建议给括号或指数下标加上 `{...}` 避免解析歧义。"),
        "8" => Some("数值范围建议使用双连字符 `--`（en-dash）而非单个 `-`。"),
        "12" | "13" => Some("缩写句点后的句间空白建议用 `\\ `，句末大写字母前用 `\\@.`。"),
        "18" => Some("LaTeX 英文双引号应使用 ``左引号'' 而非直引号 \"...\"。"),
        "24" => Some("请移除页眉/标签前的多余空格，避免意外换行。"),
        "26" => Some("建议删除标点前的多余空格。"),
        "36" => Some("建议在左括号 `(` 前保留适当空格。"),
        "44" => Some("学术三线表（booktabs）建议避免在表格中使用竖线 `|`。"),
        _ => None,
    }
}

/// Runs bundled offline `chktex` on the provided buffer text.
fn run_chktex_on_buffer(rel_path: &str, content: &str) -> Vec<DiagnosticItem> {
    let rt = detect_tex_runtime();
    if !rt.available || !rt.has_chktex {
        return Vec::new();
    }
    let bin_dir = Path::new(&rt.bin_dir);
    let Some(chktex_bin) = find_tool_in_dir(bin_dir, "chktex") else {
        return Vec::new();
    };

    let mut cmd = Command::new(&chktex_bin);
    // Suppress ultra-noisy minor spacing rules (-n1 -n8 -n12 -n13 -n36) while keeping real academic style warnings!
    cmd.args([
        "-q",
        "-v0",
        "-n1",
        "-n8",
        "-n12",
        "-n13",
        "-n24",
        "-n36",
        "-f",
        "%l\t%c\t%k\t%n\t%m\n",
    ])
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::null());
    apply_relocatable_tex_env(&mut cmd, bin_dir);

    let Ok(mut child) = cmd.spawn() else {
        return Vec::new();
    };
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(content.as_bytes());
    }
    let Ok(out) = child.wait_with_output() else {
        return Vec::new();
    };

    let stdout = String::from_utf8_lossy(&out.stdout);
    let src_lines: Vec<&str> = content.lines().collect();
    let mut items = Vec::new();

    for line in stdout.lines().take(60) {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 5 {
            continue;
        }
        let line_no = parts[0].trim().parse::<u32>().ok();
        let kind = parts[2].trim();
        let code = parts[3].trim();
        let msg = parts[4].trim();
        if msg.is_empty() {
            continue;
        }
        let severity = if kind.eq_ignore_ascii_case("Error") {
            DiagnosticSeverity::Error
        } else if kind.eq_ignore_ascii_case("Message") {
            DiagnosticSeverity::Info
        } else {
            DiagnosticSeverity::Warning
        };
        let excerpt = line_no
            .and_then(|l| src_lines.get((l.saturating_sub(1)) as usize))
            .map(|s| s.trim().to_string())
            .unwrap_or_default();

        items.push(DiagnosticItem {
            id: format!("chktex-{}-{}", code, items.len() + 1),
            severity,
            file: Some(rel_path.to_string()),
            line: line_no,
            message: format!("[ChkTeX #{}] {}", code, msg),
            raw_excerpt: excerpt,
            hint: chktex_chinese_hint(code).map(|s| s.to_string()),
            category: "ChkTeX".to_string(),
            missing_package: None,
            quick_fix: None,
        });
    }

    items
}

/// Strips TeX comments, commands, and inline math from a line to isolate natural prose for spellchecking.
fn strip_tex_commands_for_prose(line: &str) -> String {
    let code = line.split('%').next().unwrap_or("");
    let mut out = String::with_capacity(code.len());
    let chars: Vec<char> = code.chars().collect();
    let mut i = 0;
    let mut in_math = false;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '$' {
            in_math = !in_math;
            out.push(' ');
            i += 1;
            continue;
        }
        if in_math {
            out.push(' ');
            i += 1;
            continue;
        }
        if ch == '\\' {
            out.push(' ');
            i += 1;
            let cmd_start = i;
            while i < chars.len() && chars[i].is_ascii_alphabetic() {
                i += 1;
            }
            let cmd: String = chars[cmd_start..i].iter().collect();
            // Skip arguments of non-prose commands (\label, \ref, \cite, \usepackage, \begin, \end, \includegraphics)
            if matches!(
                cmd.as_str(),
                "label"
                    | "ref"
                    | "eqref"
                    | "cite"
                    | "usepackage"
                    | "documentclass"
                    | "begin"
                    | "end"
                    | "input"
                    | "include"
                    | "includegraphics"
                    | "bibliographystyle"
                    | "bibliography"
                    | "texttt"
                    | "url"
                    | "href"
            ) {
                while i < chars.len() && (chars[i] == '[' || chars[i] == '{') {
                    let close = if chars[i] == '[' { ']' } else { '}' };
                    i += 1;
                    while i < chars.len() && chars[i] != close {
                        i += 1;
                    }
                    if i < chars.len() {
                        i += 1;
                    }
                }
            }
            continue;
        }
        out.push(ch);
        i += 1;
    }
    out
}

/// Offline LaTeX academic style + English spellcheck (zero network, instant 1-click quick fixes).
fn run_offline_spell_and_style(rel_path: &str, content: &str) -> Vec<DiagnosticItem> {
    let mut items = Vec::new();
    let mut in_verbatim = false;
    let mut in_document = !content.contains("\\begin{document}");

    for (idx, raw_line) in content.lines().enumerate() {
        let line_no = (idx + 1) as u32;
        let trimmed = raw_line.trim();
        if trimmed.contains("\\begin{document}") {
            in_document = true;
            continue;
        }
        if trimmed.contains("\\begin{lstlisting}")
            || trimmed.contains("\\begin{minted}")
            || trimmed.contains("\\begin{verbatim}")
            || trimmed.contains("\\begin{tikzpicture}")
        {
            in_verbatim = true;
            continue;
        }
        if trimmed.contains("\\end{lstlisting}")
            || trimmed.contains("\\end{minted}")
            || trimmed.contains("\\end{verbatim}")
            || trimmed.contains("\\end{tikzpicture}")
        {
            in_verbatim = false;
            continue;
        }
        if !in_document || in_verbatim || trimmed.starts_with('%') {
            continue;
        }

        let code = raw_line.split('%').next().unwrap_or("");

        // 1. Straight double quotes `"..."` in prose -> ``...''
        if let Some(caps) = STRAIGHT_QUOTE_RE.captures(code) {
            let full = caps[0].to_string();
            let inner = &caps[1];
            let replacement = format!("``{}''", inner);
            items.push(DiagnosticItem {
                id: format!("style-quote-{}", line_no),
                severity: DiagnosticSeverity::Info,
                file: Some(rel_path.to_string()),
                line: Some(line_no),
                message: format!("LaTeX 排版建议：英文引号 `{}` 应写成 `{}`", full, replacement),
                raw_excerpt: trimmed.to_string(),
                hint: Some("LaTeX 中直双引号会渲染为两个右引号，学术论文标准写法为反引号 ``...''。".to_string()),
                category: "Spellcheck".to_string(),
                missing_package: None,
                quick_fix: Some(DiagnosticQuickFix {
                    label: format!("替换为 {}", replacement),
                    original: full,
                    replacement,
                }),
            });
        }

        // 2. Missing non-breaking tie `~` before `\ref` / `\eqref` / `\cite`
        if let Some(caps) = UNTIED_REF_RE.captures(code) {
            let full = caps[0].to_string();
            let replacement = format!("{}~{}", &caps[1], &caps[2]);
            items.push(DiagnosticItem {
                id: format!("style-tie-{}", line_no),
                severity: DiagnosticSeverity::Info,
                file: Some(rel_path.to_string()),
                line: Some(line_no),
                message: format!("建议在 `{}` 前使用不间断空格 `~`", &caps[2]),
                raw_excerpt: trimmed.to_string(),
                hint: Some("使用 `~` 可避免编号或引用在行首孤立换行。".to_string()),
                category: "Spellcheck".to_string(),
                missing_package: None,
                quick_fix: Some(DiagnosticQuickFix {
                    label: format!("改为 `{}`", replacement),
                    original: full,
                    replacement,
                }),
            });
        }

        let prose = strip_tex_commands_for_prose(raw_line);

        // 3. Repeated consecutive words (`the the`, `is is`) — token-wise scan catches every adjacent pair!
        let word_matches: Vec<_> = WORD_RE.find_iter(&prose).collect();
        for pair in word_matches.windows(2) {
            let m1 = pair[0];
            let m2 = pair[1];
            let between = &prose[m1.end()..m2.start()];
            if !between.is_empty()
                && between.chars().all(|c| c.is_whitespace())
                && m1.as_str().eq_ignore_ascii_case(m2.as_str())
            {
                let full = format!("{}{}{}", m1.as_str(), between, m2.as_str());
                items.push(DiagnosticItem {
                    id: format!("spell-dup-{}-{}", line_no, m1.as_str()),
                    severity: DiagnosticSeverity::Warning,
                    file: Some(rel_path.to_string()),
                    line: Some(line_no),
                    message: format!("重复单词: `{}`", full),
                    raw_excerpt: trimmed.to_string(),
                    hint: Some("检测到连续重复拼写的英文单词，可一键删除多余重复。".to_string()),
                    category: "Spellcheck".to_string(),
                    missing_package: None,
                    quick_fix: Some(DiagnosticQuickFix {
                        label: format!("改为 `{}`", m1.as_str()),
                        original: full,
                        replacement: m1.as_str().to_string(),
                    }),
                });
            }
        }

        // 4. Offline academic typo dictionary check
        for caps in WORD_RE.captures_iter(&prose) {
            let word = &caps[1];
            let lower = word.to_lowercase();
            if let Some((_, fixed)) = ACADEMIC_TYPOS.iter().find(|(bad, _)| *bad == lower) {
                let replacement = if word.chars().next().map(|c| c.is_uppercase()).unwrap_or(false) {
                    let mut chars = fixed.chars();
                    match chars.next() {
                        Some(first) => first.to_uppercase().to_string() + chars.as_str(),
                        None => fixed.to_string(),
                    }
                } else {
                    fixed.to_string()
                };
                items.push(DiagnosticItem {
                    id: format!("spell-typo-{}-{}", line_no, word),
                    severity: DiagnosticSeverity::Warning,
                    file: Some(rel_path.to_string()),
                    line: Some(line_no),
                    message: format!("疑似英文拼写错误: `{}` → 建议 `{}`", word, replacement),
                    raw_excerpt: trimmed.to_string(),
                    hint: Some("离线学术拼写词典检测到常见论文拼写笔误。".to_string()),
                    category: "Spellcheck".to_string(),
                    missing_package: None,
                    quick_fix: Some(DiagnosticQuickFix {
                        label: format!("修正为 `{}`", replacement),
                        original: word.to_string(),
                        replacement,
                    }),
                });
            }
        }
    }

    items
}

pub fn lint_latex_buffer(rel_path: &str, content: &str) -> Vec<DiagnosticItem> {
    if !rel_path.ends_with(".tex") {
        return Vec::new();
    }
    let mut results = run_chktex_on_buffer(rel_path, content);
    results.extend(run_offline_spell_and_style(rel_path, content));
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_spellcheck_and_chktex_detect_issues() {
        let sample = r#"\documentclass{article}
\begin{document}
The proposed algorithmn achieves the the best "performance" in Section \ref{sec:1}.
\end{document}
"#;
        let diags = lint_latex_buffer("main.tex", sample);
        assert!(diags.iter().any(|d| d.message.contains("algorithmn")));
        assert!(diags.iter().any(|d| d.message.contains("重复单词")));
        assert!(diags.iter().any(|d| d.message.contains("引号")));
    }
}
