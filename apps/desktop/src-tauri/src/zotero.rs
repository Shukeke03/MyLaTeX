use std::collections::HashSet;
use std::fs;
use std::path::Path;

use once_cell::sync::Lazy;
use regex::Regex;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::models::{ZoteroEntry, ZoteroSourceInfo};
use crate::project::{read_text_file, safe_join, write_text_file};

static YEAR_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b(19|20)\d{2}\b").unwrap());
static BIB_SPLIT_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?m)^\s*@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,").unwrap());
static BIB_KEY_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?im)^\s*@[a-zA-Z]+\s*\{\s*([^,\s]+)\s*,").unwrap());

fn zotero_type_to_bibtex(t: &str) -> &'static str {
    match t {
        "journalArticle" | "preprint" => "article",
        "conferencePaper" => "inproceedings",
        "book" => "book",
        "bookSection" => "incollection",
        "thesis" => "phdthesis",
        "report" => "techreport",
        "webpage" | "blogPost" => "misc",
        _ => "misc",
    }
}

fn clean_citekey_token(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_lowercase()
}

fn build_cite_key(authors: &str, year: &str, title: &str, fallback_id: &str) -> String {
    let first_author = authors
        .split(" and ")
        .next()
        .unwrap_or("")
        .split(',')
        .next()
        .unwrap_or("")
        .split_whitespace()
        .last()
        .unwrap_or("");
    let a_tok = clean_citekey_token(first_author);
    let y_tok = if year.is_empty() { "nd" } else { year };
    let stop_words = ["the", "a", "an", "on", "of", "in", "for", "to", "and", "with", "via"];
    let title_word = title
        .split(|c: char| !c.is_alphanumeric())
        .map(clean_citekey_token)
        .find(|w| w.len() >= 3 && !stop_words.contains(&w.as_str()))
        .unwrap_or_default();

    let combined = format!("{}{}{}", a_tok, y_tok, title_word);
    if combined.len() >= 3 {
        combined
    } else {
        format!("ref{}", clean_citekey_token(fallback_id))
    }
}

fn escape_bib_value(v: &str) -> String {
    v.replace('\r', " ").replace('\n', " ").trim().to_string()
}

fn format_bibtex_entry(
    entry_type: &str,
    cite_key: &str,
    title: &str,
    authors: &str,
    year: &str,
    venue: &str,
    doi: &str,
    url: &str,
) -> String {
    let mut lines = vec![format!("@{}{{{},", entry_type, cite_key)];
    if !authors.trim().is_empty() {
        lines.push(format!("  author    = {{{}}},", escape_bib_value(authors)));
    }
    if !title.trim().is_empty() {
        lines.push(format!("  title     = {{{{{}}}}},", escape_bib_value(title)));
    }
    if !venue.trim().is_empty() {
        let field = if entry_type == "inproceedings" || entry_type == "incollection" {
            "booktitle"
        } else if entry_type == "article" {
            "journal"
        } else {
            "publisher"
        };
        lines.push(format!("  {:<9} = {{{}}},", field, escape_bib_value(venue)));
    }
    if !year.trim().is_empty() {
        lines.push(format!("  year      = {{{}}},", escape_bib_value(year)));
    }
    if !doi.trim().is_empty() {
        lines.push(format!("  doi       = {{{}}},", escape_bib_value(doi)));
    }
    if !url.trim().is_empty() {
        lines.push(format!("  url       = {{{}}},", escape_bib_value(url)));
    }
    // Strip trailing comma from last field
    if let Some(last) = lines.last_mut() {
        if last.ends_with(',') {
            last.pop();
        }
    }
    lines.push("}".to_string());
    lines.join("\n")
}

/// Safely copies `zotero.sqlite` (and `-wal`/`-shm` if present) into a temp directory
/// so querying NEVER locks or disturbs a running Zotero desktop instance!
fn query_zotero_sqlite(sqlite_path: &Path, query_filter: Option<&str>) -> Result<Vec<ZoteroEntry>, String> {
    if !sqlite_path.is_file() {
        return Err(format!("未找到 Zotero 数据库文件: {}", sqlite_path.display()));
    }
    let tmp = tempfile::tempdir().map_err(|e| format!("创建临时副本目录失败: {}", e))?;
    let copy_db = tmp.path().join("zotero.sqlite");
    fs::copy(sqlite_path, &copy_db).map_err(|e| format!("复制 Zotero 数据库失败: {}", e))?;

    for suffix in ["-wal", "-shm"] {
        let src_extra = format!("{}{}", sqlite_path.display(), suffix);
        if Path::new(&src_extra).is_file() {
            let _ = fs::copy(&src_extra, tmp.path().join(format!("zotero.sqlite{}", suffix)));
        }
    }

    let sql = r#"
SELECT
  i.itemID AS itemID,
  i.key AS itemKey,
  it.typeName AS typeName,
  COALESCE((SELECT v.value FROM itemData id JOIN fields f ON f.fieldID=id.fieldID JOIN itemDataValues v ON v.valueID=id.valueID WHERE id.itemID=i.itemID AND f.fieldName='title' LIMIT 1), '') AS title,
  COALESCE((SELECT v.value FROM itemData id JOIN fields f ON f.fieldID=id.fieldID JOIN itemDataValues v ON v.valueID=id.valueID WHERE id.itemID=i.itemID AND f.fieldName='date' LIMIT 1), '') AS dateStr,
  COALESCE((SELECT v.value FROM itemData id JOIN fields f ON f.fieldID=id.fieldID JOIN itemDataValues v ON v.valueID=id.valueID WHERE id.itemID=i.itemID AND f.fieldName IN ('publicationTitle','proceedingsTitle','bookTitle','conferenceName','publisher') LIMIT 1), '') AS venue,
  COALESCE((SELECT v.value FROM itemData id JOIN fields f ON f.fieldID=id.fieldID JOIN itemDataValues v ON v.valueID=id.valueID WHERE id.itemID=i.itemID AND f.fieldName='DOI' LIMIT 1), '') AS doi,
  COALESCE((SELECT v.value FROM itemData id JOIN fields f ON f.fieldID=id.fieldID JOIN itemDataValues v ON v.valueID=id.valueID WHERE id.itemID=i.itemID AND f.fieldName='url' LIMIT 1), '') AS url,
  COALESCE((SELECT group_concat(CASE WHEN c.firstName != '' THEN c.lastName || ', ' || c.firstName ELSE c.lastName END, ' and ') FROM (SELECT c2.firstName, c2.lastName FROM itemCreators ic JOIN creators c2 ON c2.creatorID=ic.creatorID WHERE ic.itemID=i.itemID ORDER BY ic.orderIndex) c), '') AS authors
FROM items i
JOIN itemTypes it ON it.itemTypeID = i.itemTypeID
WHERE i.itemID NOT IN (SELECT itemID FROM deletedItems)
  AND it.typeName NOT IN ('attachment', 'note', 'annotation')
ORDER BY i.dateModified DESC
LIMIT 600;
"#;

    let conn = Connection::open_with_flags(&copy_db, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("打开 Zotero SQLite 数据库失败: {}", e))?;
    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| format!("准备 Zotero SQL 查询失败: {}", e))?;

    let rows_iter = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(1).unwrap_or_default(),
                row.get::<_, String>(2).unwrap_or_else(|_| "misc".to_string()),
                row.get::<_, String>(3).unwrap_or_default(),
                row.get::<_, String>(4).unwrap_or_default(),
                row.get::<_, String>(5).unwrap_or_default(),
                row.get::<_, String>(6).unwrap_or_default(),
                row.get::<_, String>(7).unwrap_or_default(),
                row.get::<_, String>(8).unwrap_or_default(),
            ))
        })
        .map_err(|e| format!("读取 Zotero 数据库出错: {}", e))?;

    let filter_lower = query_filter.map(|q| q.trim().to_lowercase()).unwrap_or_default();
    let mut used_keys: HashSet<String> = HashSet::new();
    let mut entries = Vec::new();

    for row_res in rows_iter {
        let Ok((item_key, type_name, raw_title, date_str, raw_venue, raw_doi, raw_url, raw_authors)) =
            row_res
        else {
            continue;
        };
        let title = raw_title.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let entry_type = zotero_type_to_bibtex(&type_name).to_string();
        let authors = raw_authors.trim().to_string();
        let year = YEAR_RE
            .find(&date_str)
            .map(|m| m.as_str().to_string())
            .unwrap_or_default();
        let venue = raw_venue.trim().to_string();
        let doi = raw_doi.trim().to_string();
        let url = raw_url.trim().to_string();

        let base_key = build_cite_key(&authors, &year, &title, &item_key);
        let mut cite_key = base_key.clone();
        let mut suffix = b'a';
        while !used_keys.insert(cite_key.clone()) {
            cite_key = format!("{}{}", base_key, suffix as char);
            suffix = suffix.saturating_add(1);
        }

        if !filter_lower.is_empty() {
            let hay = format!("{} {} {} {} {}", title, authors, year, venue, cite_key).to_lowercase();
            if !hay.contains(&filter_lower) {
                continue;
            }
        }

        let bibtex = format_bibtex_entry(
            &entry_type,
            &cite_key,
            &title,
            &authors,
            &year,
            &venue,
            &doi,
            &url,
        );

        entries.push(ZoteroEntry {
            id: if item_key.is_empty() {
                cite_key.clone()
            } else {
                item_key
            },
            cite_key,
            entry_type,
            title,
            authors,
            year,
            venue,
            doi,
            url,
            bibtex,
        });
    }

    Ok(entries)
}

fn parse_bib_file(path: &Path, query_filter: Option<&str>) -> Result<Vec<ZoteroEntry>, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 .bib 文件失败: {}", e))?;
    let filter_lower = query_filter.map(|q| q.trim().to_lowercase()).unwrap_or_default();

    let matches: Vec<_> = BIB_SPLIT_RE.find_iter(&raw).collect();
    let mut entries = Vec::new();
    let field_re = Regex::new(r#"(?im)^\s*([a-zA-Z]+)\s*=\s*[\{"'](.+?)[\}"']\s*,?\s*$"#).unwrap();

    for (idx, m) in matches.iter().enumerate() {
        let start = m.start();
        let end = matches.get(idx + 1).map(|n| n.start()).unwrap_or(raw.len());
        let block = raw[start..end].trim().to_string();
        let Some(caps) = BIB_SPLIT_RE.captures(&block) else {
            continue;
        };
        let entry_type = caps[1].to_lowercase();
        let cite_key = caps[2].trim().to_string();
        let mut title = String::new();
        let mut authors = String::new();
        let mut year = String::new();
        let mut venue = String::new();
        let mut doi = String::new();
        let mut url = String::new();

        for fcaps in field_re.captures_iter(&block) {
            let k = fcaps[1].to_lowercase();
            let v = fcaps[2]
                .trim()
                .trim_matches(|c| c == '{' || c == '}')
                .to_string();
            match k.as_str() {
                "title" => title = v,
                "author" => authors = v,
                "year" => year = v,
                "journal" | "booktitle" | "publisher" => {
                    if venue.is_empty() {
                        venue = v;
                    }
                }
                "doi" => doi = v,
                "url" => url = v,
                _ => {}
            }
        }

        if !filter_lower.is_empty() {
            let hay = format!("{} {} {} {} {}", title, authors, year, venue, cite_key).to_lowercase();
            if !hay.contains(&filter_lower) {
                continue;
            }
        }

        entries.push(ZoteroEntry {
            id: cite_key.clone(),
            cite_key,
            entry_type,
            title,
            authors,
            year,
            venue,
            doi,
            url,
            bibtex: block,
        });
    }

    Ok(entries)
}

fn parse_ris_file(path: &Path, query_filter: Option<&str>) -> Result<Vec<ZoteroEntry>, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 .ris 文件失败: {}", e))?;
    let filter_lower = query_filter.map(|q| q.trim().to_lowercase()).unwrap_or_default();
    let mut entries = Vec::new();

    for (idx, chunk) in raw.split("ER  -").enumerate() {
        let mut entry_type = "misc";
        let mut title = String::new();
        let mut authors: Vec<String> = Vec::new();
        let mut year = String::new();
        let mut venue = String::new();
        let mut doi = String::new();
        let mut url = String::new();

        for line in chunk.lines() {
            if line.len() < 6 || &line[2..6] != "  - " {
                continue;
            }
            let tag = &line[..2];
            let val = line[6..].trim();
            match tag {
                "TY" => {
                    entry_type = match val {
                        "JOUR" => "article",
                        "CONF" | "CPAPER" => "inproceedings",
                        "BOOK" => "book",
                        "THES" => "phdthesis",
                        _ => "misc",
                    };
                }
                "TI" | "T1" => {
                    if title.is_empty() {
                        title = val.to_string();
                    }
                }
                "AU" | "A1" => authors.push(val.to_string()),
                "PY" | "Y1" => {
                    if year.is_empty() {
                        year = YEAR_RE
                            .find(val)
                            .map(|m| m.as_str().to_string())
                            .unwrap_or_else(|| val.to_string());
                    }
                }
                "JO" | "JF" | "T2" => {
                    if venue.is_empty() {
                        venue = val.to_string();
                    }
                }
                "DO" => doi = val.to_string(),
                "UR" => url = val.to_string(),
                _ => {}
            }
        }
        if title.is_empty() {
            continue;
        }
        let author_str = authors.join(" and ");
        let cite_key = build_cite_key(&author_str, &year, &title, &format!("ris{}", idx));
        if !filter_lower.is_empty() {
            let hay = format!("{} {} {} {} {}", title, author_str, year, venue, cite_key).to_lowercase();
            if !hay.contains(&filter_lower) {
                continue;
            }
        }
        let bibtex = format_bibtex_entry(
            entry_type,
            &cite_key,
            &title,
            &author_str,
            &year,
            &venue,
            &doi,
            &url,
        );
        entries.push(ZoteroEntry {
            id: format!("ris-{}", idx),
            cite_key,
            entry_type: entry_type.to_string(),
            title,
            authors: author_str,
            year,
            venue,
            doi,
            url,
            bibtex,
        });
    }

    Ok(entries)
}

fn parse_csl_json(path: &Path, query_filter: Option<&str>) -> Result<Vec<ZoteroEntry>, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 CSL JSON 文件失败: {}", e))?;
    let arr: Vec<Value> =
        serde_json::from_str(&raw).map_err(|e| format!("无效的 CSL JSON 格式: {}", e))?;
    let filter_lower = query_filter.map(|q| q.trim().to_lowercase()).unwrap_or_default();
    let mut entries = Vec::new();

    for (idx, item) in arr.iter().enumerate() {
        let title = item["title"].as_str().unwrap_or("").trim().to_string();
        if title.is_empty() {
            continue;
        }
        let t = item["type"].as_str().unwrap_or("");
        let entry_type = match t {
            "article-journal" => "article",
            "paper-conference" => "inproceedings",
            "book" => "book",
            "thesis" => "phdthesis",
            _ => "misc",
        };
        let authors = item["author"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| {
                        let fam = a["family"].as_str().unwrap_or("");
                        let giv = a["given"].as_str().unwrap_or("");
                        if !fam.is_empty() && !giv.is_empty() {
                            Some(format!("{}, {}", fam, giv))
                        } else if !fam.is_empty() {
                            Some(fam.to_string())
                        } else {
                            a["literal"].as_str().map(|s| s.to_string())
                        }
                    })
                    .collect::<Vec<_>>()
                    .join(" and ")
            })
            .unwrap_or_default();
        let year = item["issued"]["date-parts"][0][0]
            .as_i64()
            .map(|y| y.to_string())
            .or_else(|| {
                item["issued"]["date-parts"][0][0]
                    .as_str()
                    .map(|s| s.to_string())
            })
            .unwrap_or_default();
        let venue = item["container-title"].as_str().unwrap_or("").to_string();
        let doi = item["DOI"].as_str().unwrap_or("").to_string();
        let url = item["URL"].as_str().unwrap_or("").to_string();
        let cite_key = item["id"]
            .as_str()
            .filter(|s| s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'))
            .map(|s| s.to_string())
            .unwrap_or_else(|| build_cite_key(&authors, &year, &title, &format!("csl{}", idx)));

        if !filter_lower.is_empty() {
            let hay = format!("{} {} {} {} {}", title, authors, year, venue, cite_key).to_lowercase();
            if !hay.contains(&filter_lower) {
                continue;
            }
        }
        let bibtex = format_bibtex_entry(
            entry_type,
            &cite_key,
            &title,
            &authors,
            &year,
            &venue,
            &doi,
            &url,
        );
        entries.push(ZoteroEntry {
            id: cite_key.clone(),
            cite_key,
            entry_type: entry_type.to_string(),
            title,
            authors,
            year,
            venue,
            doi,
            url,
            bibtex,
        });
    }

    Ok(entries)
}

/// Automatically detects local offline Zotero SQLite database (`~/Zotero/zotero.sqlite`
/// on macOS/Windows/Linux and `%APPDATA%\Zotero\...` fallback on Windows).
pub fn detect_zotero_sources() -> Vec<ZoteroSourceInfo> {
    let mut found = Vec::new();
    let mut candidates = Vec::new();
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join("Zotero").join("zotero.sqlite"));
        candidates.push(home.join("Documents").join("Zotero").join("zotero.sqlite"));
    }
    #[cfg(windows)]
    if let Some(appdata) = dirs::config_dir() {
        let profiles = appdata.join("Zotero").join("Zotero").join("Profiles");
        if let Ok(entries) = fs::read_dir(profiles) {
            for e in entries.flatten() {
                candidates.push(e.path().join("zotero.sqlite"));
            }
        }
    }
    for cand in candidates {
        if cand.is_file() {
            let count = query_zotero_sqlite(&cand, None)
                .map(|v| v.len())
                .unwrap_or(0);
            found.push(ZoteroSourceInfo {
                kind: "sqlite".to_string(),
                label: "本机 Zotero 离线文献库 (zotero.sqlite)".to_string(),
                path: cand.to_string_lossy().to_string(),
                item_count: count,
            });
            break;
        }
    }
    found
}

pub fn query_zotero_library(
    source_path: &str,
    query: Option<String>,
) -> Result<Vec<ZoteroEntry>, String> {
    let p = Path::new(source_path);
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    let q = query.as_deref();
    match ext.as_str() {
        "sqlite" | "db" => query_zotero_sqlite(p, q),
        "bib" => parse_bib_file(p, q),
        "ris" => parse_ris_file(p, q),
        "json" => parse_csl_json(p, q),
        _ => Err(format!("不支持的文献库格式: .{}（支持 zotero.sqlite / .bib / .ris / .json）", ext)),
    }
}

/// Merges selected Zotero entries into the project's `.bib` file without duplicating existing citekeys.
pub fn sync_entries_to_bib(
    project_root: &str,
    bib_rel_path: &str,
    entries: Vec<ZoteroEntry>,
) -> Result<usize, String> {
    let target = safe_join(Path::new(project_root), bib_rel_path)?;
    let existing = if target.is_file() {
        read_text_file(project_root, bib_rel_path)?
    } else {
        String::new()
    };

    let mut existing_keys: HashSet<String> = BIB_KEY_RE
        .captures_iter(&existing)
        .map(|c| c[1].trim().to_lowercase())
        .collect();

    let mut appended = String::new();
    let mut added_count = 0usize;

    for entry in entries {
        if existing_keys.insert(entry.cite_key.to_lowercase()) {
            if !existing.trim().is_empty() || !appended.is_empty() {
                appended.push_str("\n\n");
            }
            appended.push_str(entry.bibtex.trim());
            added_count += 1;
        }
    }

    if added_count > 0 {
        let mut combined = existing.trim_end().to_string();
        combined.push_str(&appended);
        combined.push('\n');
        write_text_file(project_root, bib_rel_path, &combined)?;
    }

    Ok(added_count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ris_and_bib_sync_deduplicates_keys() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_string_lossy().to_string();
        let ris = "TY  - JOUR\nTI  - Attention Is All You Need\nAU  - Vaswani, Ashish\nPY  - 2017\nJO  - NeurIPS\nER  -\n";
        let ris_path = tmp.path().join("export.ris");
        fs::write(&ris_path, ris).unwrap();

        let entries = query_zotero_library(&ris_path.to_string_lossy(), None).unwrap();
        assert_eq!(entries.len(), 1);
        assert!(entries[0].bibtex.contains("@article{"));

        let added1 = sync_entries_to_bib(&dir, "references.bib", entries.clone()).unwrap();
        assert_eq!(added1, 1);
        let added2 = sync_entries_to_bib(&dir, "references.bib", entries).unwrap();
        assert_eq!(added2, 0);
    }
}
