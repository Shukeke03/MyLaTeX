use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::history::compute_line_diff;
use crate::models::{FileDiffResult, GitCommitEntry, GitFileChange, GitStatusInfo};
use crate::project::safe_join;
use crate::tex_runtime::hide_console_window;

const LATEX_GITIGNORE: &str = r#"# MyLaTeX hidden build & history cache
.mylatex/

# LaTeX auxiliary files
*.aux
*.bbl
*.bcf
*.blg
*.fdb_latexmk
*.fls
*.lof
*.log
*.lot
*.nav
*.out
*.run.xml
*.snm
*.synctex.gz
*.toc
*.vrb
*.xdv

# OS files
.DS_Store
Thumbs.db
"#;

fn build_git_path() -> String {
    let mut dirs_list: Vec<PathBuf> = Vec::new();
    if let Ok(existing) = env::var("PATH") {
        dirs_list.extend(env::split_paths(&existing));
    }
    #[cfg(windows)]
    {
        for extra in [
            r"C:\Program Files\Git\cmd",
            r"C:\Program Files\Git\bin",
            r"C:\Program Files (x86)\Git\cmd",
        ] {
            let p = PathBuf::from(extra);
            if p.is_dir() && !dirs_list.iter().any(|d| d == &p) {
                dirs_list.push(p);
            }
        }
        if let Some(local) = dirs::data_local_dir() {
            let user_git = local.join("Programs").join("Git").join("cmd");
            if user_git.is_dir() && !dirs_list.iter().any(|d| d == &user_git) {
                dirs_list.push(user_git);
            }
        }
    }
    #[cfg(not(windows))]
    {
        for extra in ["/usr/bin", "/bin", "/opt/homebrew/bin", "/usr/local/bin"] {
            let p = PathBuf::from(extra);
            if !dirs_list.iter().any(|d| d == &p) {
                dirs_list.push(p);
            }
        }
    }
    env::join_paths(&dirs_list)
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn run_git(project_root: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(project_root)
        .env("PATH", build_git_path())
        .env("LC_ALL", "C");
    hide_console_window(&mut cmd);
    cmd.output().map_err(|e| format!("无法执行 git 命令: {}", e))
}

fn is_git_available() -> bool {
    let mut cmd = Command::new("git");
    cmd.arg("--version").env("PATH", build_git_path());
    hide_console_window(&mut cmd);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

pub fn git_status(project_root: &str) -> Result<GitStatusInfo, String> {
    if !Path::new(project_root).is_dir() {
        return Err(format!("项目目录不存在: {}", project_root));
    }
    if !is_git_available() {
        return Ok(GitStatusInfo {
            git_available: false,
            is_repo: false,
            branch: String::new(),
            ahead: 0,
            behind: 0,
            remotes: Vec::new(),
            changes: Vec::new(),
        });
    }

    let check = run_git(project_root, &["rev-parse", "--is-inside-work-tree"])?;
    if !check.status.success() {
        return Ok(GitStatusInfo {
            git_available: true,
            is_repo: false,
            branch: String::new(),
            ahead: 0,
            behind: 0,
            remotes: Vec::new(),
            changes: Vec::new(),
        });
    }

    let status_out = run_git(
        project_root,
        &["status", "--porcelain=v1", "-b", "-uall"],
    )?;
    let stdout = String::from_utf8_lossy(&status_out.stdout);

    let mut branch = "main".to_string();
    let mut ahead = 0u32;
    let mut behind = 0u32;
    let mut changes = Vec::new();

    for line in stdout.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            // e.g. `main...origin/main [ahead 1, behind 2]` or `No commits yet on main`
            if let Some(b) = rest.strip_prefix("No commits yet on ") {
                branch = b.trim().to_string();
            } else {
                let before_dots = rest.split("...").next().unwrap_or(rest);
                branch = before_dots
                    .split_whitespace()
                    .next()
                    .unwrap_or("HEAD")
                    .to_string();
                if let Some(bracket) = rest.split('[').nth(1) {
                    let inner = bracket.trim_end_matches(']');
                    for part in inner.split(',') {
                        let p = part.trim();
                        if let Some(num) = p.strip_prefix("ahead ") {
                            ahead = num.trim().parse().unwrap_or(0);
                        } else if let Some(num) = p.strip_prefix("behind ") {
                            behind = num.trim().parse().unwrap_or(0);
                        }
                    }
                }
            }
            continue;
        }
        if line.len() < 4 {
            continue;
        }
        let bytes = line.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let raw_path = line[3..].trim();
        let clean_path = raw_path
            .split(" -> ")
            .last()
            .unwrap_or(raw_path)
            .trim_matches('"')
            .to_string();

        if clean_path.starts_with(".mylatex/") {
            continue;
        }

        let (status, staged, unstaged) = if x == '?' && y == '?' {
            ("?".to_string(), false, true)
        } else {
            let st = x != ' ';
            let ust = y != ' ';
            let code = if y != ' ' { y } else { x };
            (code.to_string(), st, ust)
        };

        changes.push(GitFileChange {
            path: clean_path,
            status,
            staged,
            unstaged,
        });
    }

    let remotes_out = run_git(project_root, &["remote"])?;
    let remotes: Vec<String> = String::from_utf8_lossy(&remotes_out.stdout)
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    Ok(GitStatusInfo {
        git_available: true,
        is_repo: true,
        branch,
        ahead,
        behind,
        remotes,
        changes,
    })
}

pub fn git_init(project_root: &str) -> Result<GitStatusInfo, String> {
    let out = run_git(project_root, &["init", "-b", "main"])
        .or_else(|_| run_git(project_root, &["init"]))?;
    if !out.status.success() {
        let fallback = run_git(project_root, &["init"])?;
        if !fallback.status.success() {
            return Err(String::from_utf8_lossy(&fallback.stderr).to_string());
        }
    }
    let gi_path = Path::new(project_root).join(".gitignore");
    if !gi_path.exists() {
        let _ = fs::write(gi_path, LATEX_GITIGNORE);
    }
    git_status(project_root)
}

pub fn git_stage(project_root: &str, paths: Vec<String>) -> Result<GitStatusInfo, String> {
    let mut args: Vec<String> = vec!["add".to_string()];
    if paths.is_empty() {
        args.push("-A".to_string());
    } else {
        args.push("--".to_string());
        args.extend(paths);
    }
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let out = run_git(project_root, &arg_refs)?;
    if !out.status.success() {
        return Err(format!(
            "git add 失败: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    git_status(project_root)
}

pub fn git_unstage(project_root: &str, paths: Vec<String>) -> Result<GitStatusInfo, String> {
    let mut args: Vec<String> = vec!["reset".to_string(), "HEAD".to_string(), "--".to_string()];
    args.extend(paths);
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let out = run_git(project_root, &arg_refs)?;
    if !out.status.success() {
        // Fallback for repos without an initial commit
        let mut rm_args: Vec<String> = vec!["rm".to_string(), "--cached".to_string(), "--".to_string()];
        rm_args.extend(args.into_iter().skip(3));
        let rm_refs: Vec<&str> = rm_args.iter().map(|s| s.as_str()).collect();
        let _ = run_git(project_root, &rm_refs);
    }
    git_status(project_root)
}

pub fn git_discard(project_root: &str, rel_path: &str) -> Result<GitStatusInfo, String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    // Check if tracked; if untracked remove file, otherwise checkout from HEAD
    let tracked = run_git(project_root, &["ls-files", "--error-unmatch", "--", rel_path])?;
    if tracked.status.success() {
        let out = run_git(project_root, &["checkout", "--", rel_path])?;
        if !out.status.success() {
            return Err(format!(
                "放弃更改失败: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
    } else if target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("删除未跟踪文件失败: {}", e))?;
    }
    git_status(project_root)
}

pub fn git_commit(project_root: &str, message: &str) -> Result<GitStatusInfo, String> {
    let msg = message.trim();
    if msg.is_empty() {
        return Err("提交信息不能为空".to_string());
    }
    // Ensure local repo has user.name / user.email if not globally configured
    let name_chk = run_git(project_root, &["config", "user.name"])?;
    if !name_chk.status.success() || name_chk.stdout.is_empty() {
        let _ = run_git(project_root, &["config", "user.name", "MyLaTeX Author"]);
    }
    let mail_chk = run_git(project_root, &["config", "user.email"])?;
    if !mail_chk.status.success() || mail_chk.stdout.is_empty() {
        let _ = run_git(project_root, &["config", "user.email", "author@mylatex.local"]);
    }

    let out = run_git(project_root, &["commit", "-m", msg])?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let std = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(format!("git commit 失败: {} {}", err, std));
    }
    git_status(project_root)
}

pub fn git_log(project_root: &str, limit: usize) -> Result<Vec<GitCommitEntry>, String> {
    let lim = limit.clamp(1, 100).to_string();
    let out = run_git(
        project_root,
        &[
            "log",
            "-n",
            &lim,
            "--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s",
        ],
    )?;
    if !out.status.success() {
        return Ok(Vec::new());
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let mut list = Vec::new();
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() >= 5 {
            list.push(GitCommitEntry {
                hash: parts[0].to_string(),
                short_hash: parts[1].to_string(),
                author: parts[2].to_string(),
                relative_date: parts[3].to_string(),
                message: parts[4].to_string(),
            });
        }
    }
    Ok(list)
}

pub fn git_diff_file(project_root: &str, rel_path: &str, staged: bool) -> Result<FileDiffResult, String> {
    let target = safe_join(Path::new(project_root), rel_path)?;
    let head_spec = format!("HEAD:{}", rel_path);
    let old_text = if staged {
        run_git(project_root, &["show", &head_spec])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default()
    } else {
        // Compare working tree against index (or HEAD)
        let idx_spec = format!(":{}", rel_path);
        run_git(project_root, &["show", &idx_spec])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .or_else(|| {
                run_git(project_root, &["show", &head_spec])
                    .ok()
                    .filter(|o| o.status.success())
                    .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            })
            .unwrap_or_default()
    };

    let new_text = if staged {
        let idx_spec = format!(":{}", rel_path);
        run_git(project_root, &["show", &idx_spec])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default()
    } else {
        fs::read_to_string(&target).unwrap_or_default()
    };

    let (lines, added_count, removed_count) = compute_line_diff(&old_text, &new_text);
    Ok(FileDiffResult {
        file: rel_path.to_string(),
        added_count,
        removed_count,
        lines,
    })
}

pub fn git_branches(project_root: &str) -> Result<Vec<String>, String> {
    let out = run_git(project_root, &["branch", "--format=%(refname:short)"])?;
    if !out.status.success() {
        return Ok(Vec::new());
    }
    Ok(String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect())
}

pub fn git_checkout(project_root: &str, branch: &str, create: bool) -> Result<GitStatusInfo, String> {
    let b = branch.trim();
    if b.is_empty() {
        return Err("分支名不能为空".to_string());
    }
    let out = if create {
        run_git(project_root, &["checkout", "-b", b])?
    } else {
        run_git(project_root, &["checkout", b])?
    };
    if !out.status.success() {
        return Err(format!(
            "切换分支失败: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    git_status(project_root)
}

pub fn git_sync(project_root: &str, action: &str) -> Result<String, String> {
    let out = match action {
        "pull" => run_git(project_root, &["pull", "--rebase"])?,
        "push" => run_git(project_root, &["push"])?,
        _ => return Err(format!("不支持的 Git 同步动作: {}", action)),
    };
    if out.status.success() {
        let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
        Ok(if msg.is_empty() {
            format!("git {} 完成", action)
        } else {
            msg
        })
    } else {
        Err(format!(
            "git {} 失败: {}",
            action,
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::write_text_file;

    #[test]
    fn git_init_stage_commit_diff_workflow() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_string_lossy().to_string();
        write_text_file(&dir, "main.tex", "\\section{Init}\n").unwrap();

        let st = git_init(&dir).unwrap();
        assert!(st.is_repo);
        assert!(st.changes.iter().any(|c| c.path == "main.tex"));

        let st2 = git_stage(&dir, vec![]).unwrap();
        assert!(st2.changes.iter().any(|c| c.path == "main.tex" && c.staged));

        let st3 = git_commit(&dir, "Initial LaTeX draft").unwrap();
        assert!(st3.changes.is_empty());

        write_text_file(&dir, "main.tex", "\\section{Init}\nAdded line\n").unwrap();
        let diff = git_diff_file(&dir, "main.tex", false).unwrap();
        assert_eq!(diff.added_count, 1);

        let log = git_log(&dir, 5).unwrap();
        assert_eq!(log.len(), 1);
        assert_eq!(log[0].message, "Initial LaTeX draft");
    }
}
