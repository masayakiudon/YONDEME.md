use std::{
    collections::HashMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    sync::Mutex,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::FsExt;

const MAX_DOCUMENT: u64 = 8 * 1024 * 1024;
const MAX_IMAGE: u64 = 16 * 1024 * 1024;

#[derive(Default)]
pub struct LinkRoots(Mutex<HashMap<PathBuf, PathBuf>>);

pub(crate) fn supported_document(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown" | "txt" | "json" | "csv" | "tsv"))
}

fn resolve_relative(
    source: &Path, root: &Path, parts: &[String], accepts: fn(&Path) -> bool,
) -> Result<PathBuf, String> {
    let mut target = source.parent().ok_or("リンク元のフォルダがありません。")?.to_path_buf();
    if parts.is_empty() || parts.len() > 128 || !target.starts_with(root) {
        return Err("リンク元のフォルダ内の文書だけを開けます。".into());
    }
    for part in parts {
        if part == ".." {
            if target == root || !target.pop() {
                return Err("リンク元のフォルダの外にあるファイルは開けません。".into());
            }
        } else {
            if part.is_empty() || part == "." || part.chars().any(|c| matches!(c, '/' | '\\' | ':') || c.is_control()) {
                return Err("無効な相対パスです。".into());
            }
            target.push(part);
        }
    }
    if !accepts(&target) {
        return Err("この種類のファイルはYONDEME.mdで開けません。".into());
    }
    let canonical = fs::canonicalize(target).map_err(|_| "リンク先のファイルが見つかりません。")?;
    if !canonical.starts_with(root) || !accepts(&canonical) {
        return Err("リンク元のフォルダの外にあるファイルは開けません。".into());
    }
    if !fs::metadata(&canonical).is_ok_and(|metadata| metadata.is_file()) {
        return Err("リンク先は通常のファイルではありません。".into());
    }
    Ok(canonical)
}

fn relative_target(source: &Path, root: &Path, parts: &[String]) -> Result<PathBuf, String> {
    resolve_relative(source, root, parts, supported_document)
}

fn authorized_source(app: &AppHandle, source: String) -> Result<(PathBuf, PathBuf), String> {
    if source.starts_with("content://") {
        return Err("この場所では相対リンクをたどれません。リンク先を「ファイルを開く」から選んでください。".into());
    }
    let path = if source.starts_with("file://") {
        tauri::Url::parse(&source)
            .ok().and_then(|url| url.to_file_path().ok())
            .ok_or("リンク元のファイルURLが無効です。")?
    } else {
        PathBuf::from(source)
    };
    if !path.is_absolute() {
        return Err("リンク元のファイルを開き直してください。".into());
    }
    let scope = app.fs_scope();
    if scope.is_forbidden(&path) {
        return Err("リンク元のファイルにアクセスできません。".into());
    }
    // Never use an arbitrary ungranted path as a directory grant.
    let canonical = fs::canonicalize(&path).map_err(|_| "リンク元のファイルを開き直してください。")?;
    if !supported_document(&canonical) || !canonical.is_file() {
        return Err("リンク元は対応する文書ファイルではありません。".into());
    }
    let roots = app.state::<LinkRoots>();
    let root = if let Some(root) = roots.0.lock().map_err(|_| "リンク先を開けませんでした。")?.get(&canonical).cloned() {
        root
    } else if scope.is_allowed(&path) {
        canonical.parent().ok_or("リンク元のフォルダがありません。")?.to_owned()
    } else {
        return Err("権限を確認するため、リンク元を「ファイルを開く」から選び直してください。".into());
    };
    Ok((canonical, root))
}

fn image_mime(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

fn image_header_matches(mime: &str, bytes: &[u8]) -> bool {
    match mime {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(b"\xff\xd8\xff"),
        "image/gif" => bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a"),
        "image/webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        _ => false,
    }
}

fn read_image(app: &AppHandle, source: String, parts: &[String]) -> Result<serde_json::Value, String> {
    let (source, root) = authorized_source(app, source)?;
    if !source.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| {
        matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown")
    }) {
        return Err("Markdown文書の相対画像だけを読み込めます。".into());
    }
    let target = resolve_relative(&source, &root, parts, |path| image_mime(path).is_some())?;
    if app.fs_scope().is_forbidden(&target) {
        return Err("画像の読み込みが許可されていません。".into());
    }
    let file = File::open(&target).map_err(|_| "画像を開けませんでした。")?;
    let meta = file.metadata().map_err(|_| "画像の情報を読み込めませんでした。")?;
    if !meta.is_file() || meta.len() > MAX_IMAGE {
        return Err("通常の画像ファイルのみ表示できます（16 MB以下）。".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_IMAGE + 1).read_to_end(&mut bytes).map_err(|_| "画像を読み込めませんでした。")?;
    if bytes.len() as u64 > MAX_IMAGE { return Err("画像が16 MBを超えています。".into()); }
    let mime = image_mime(&target).ok_or("対応する画像形式ではありません。")?;
    if !image_header_matches(mime, &bytes) { return Err("画像形式と拡張子が一致しません。".into()); }
    // Base64 avoids expanding large images into integer arrays on WebKit IPC fallback.
    Ok(serde_json::json!({ "mime": mime, "data": STANDARD.encode(bytes) }))
}

#[tauri::command]
pub async fn read_linked_image(app: AppHandle, source: String, parts: Vec<String>) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || read_image(&app, source, &parts))
        .await.map_err(|_| "画像を読み込めませんでした。")?
}

#[tauri::command]
pub async fn read_linked_document(
    app: AppHandle,
    source: String,
    parts: Vec<String>,
) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (canonical, root) = authorized_source(&app, source)?;
        let scope = app.fs_scope();
        let roots = app.state::<LinkRoots>();
        let target = relative_target(&canonical, &root, &parts)?;
        if scope.is_forbidden(&target) {
            return Err("リンク先のファイルにアクセスできません。".into());
        }
        let file = File::open(&target).map_err(|_| "リンク先のファイルにアクセスできません。")?;
        let mut bytes = Vec::new();
        file.take(MAX_DOCUMENT + 1).read_to_end(&mut bytes).map_err(|_| "リンク先を読み込めませんでした。")?;
        if bytes.len() as u64 > MAX_DOCUMENT {
            return Err("リンク先は8 MBを超えています。「ファイルを開く」から選んでください。".into());
        }
        // Keep the fs plugin's read/write scope unchanged. Commit only a read
        // root for navigating from this linked document during this app session.
        roots.0.lock().map_err(|_| "リンク先を開けませんでした。")?.insert(target, root);
        Ok(tauri::ipc::Response::new(bytes))
    }).await.map_err(|_| "リンク先を開けませんでした。")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn resolves_document_children_and_blocks_symlinks_outside() {
        use std::os::unix::fs::symlink;
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let workspace = std::env::temp_dir().join(format!("yomu-links-{nonce}"));
        let root = workspace.join("project");
        let docs = root.join("docs");
        fs::create_dir_all(&docs).unwrap();
        let source = root.join("README.md");
        let child = docs.join("notice.json");
        let outside = workspace.join("outside.md");
        fs::write(&source, b"# example").unwrap();
        fs::write(&child, b"{}").unwrap();
        fs::write(&outside, b"# outside").unwrap();
        symlink(&outside, docs.join("external.md")).unwrap();
        let root = fs::canonicalize(&root).unwrap();
        let resolve = |source: &Path, parts: &[&str]| {
            relative_target(source, &root, &parts.iter().map(|part| part.to_string()).collect::<Vec<_>>())
        };
        assert_eq!(resolve(&root.join("README.md"), &["docs", "notice.json"]).unwrap(), fs::canonicalize(&child).unwrap());
        assert_eq!(resolve(&root.join("docs/notice.json"), &["..", "README.md"]).unwrap(), fs::canonicalize(&source).unwrap());
        assert!(resolve(&root.join("README.md"), &["docs", "external.md"]).is_err());
        fs::remove_dir_all(workspace).unwrap();
    }

    #[test]
    fn recognizes_only_matching_raster_headers() {
        assert_eq!(image_mime(Path::new("docs/screenshot.PNG")), Some("image/png"));
        assert_eq!(image_mime(Path::new("docs/screenshot.svg")), None);
        assert!(image_header_matches("image/png", b"\x89PNG\r\n\x1a\n"));
        assert!(!image_header_matches("image/png", b"<svg>"));
        assert!(image_header_matches("image/webp", b"RIFF\0\0\0\0WEBP"));
    }

    #[test]
    fn refuses_escape_and_invalid_paths_before_reading() {
        let root = std::env::temp_dir().join("yomu-link-root");
        let base = root.join("README.md");
        for parts in [&["..", "outside.md"][..], &["/absolute.md"], &["file.md:stream"], &["script.sh"]] {
            assert!(relative_target(&base, &root, &parts.iter().map(|part| part.to_string()).collect::<Vec<_>>()).is_err());
        }
    }
}

#[tauri::command]
pub fn open_preview_url(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let url = tauri::Url::parse(&url).map_err(|_| "リンクが無効です。")?;
    let allowed = match url.scheme() {
        "https" | "http" => url.host_str().is_some() && url.username().is_empty() && url.password().is_none(),
        "mailto" => true,
        _ => false,
    };
    if !allowed {
        return Err("このURL形式は開けません。".into());
    }
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|_| "外部ブラウザで開けませんでした。".into())
}
