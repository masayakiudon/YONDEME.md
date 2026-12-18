mod document_links;
#[cfg(any(target_os = "macos", target_os = "ios"))]
mod apple_translation;

use std::sync::Mutex;

use tauri::{Emitter, Manager};
#[cfg(desktop)]
use tauri_plugin_fs::FsExt;

#[cfg(target_os = "android")]
use tauri::State;

#[derive(Default)]
struct OpenedFiles(Mutex<Vec<String>>);

#[tauri::command]
fn opened_files(app: tauri::AppHandle) -> Vec<String> {
    std::mem::take(&mut *app.state::<OpenedFiles>().0.lock().unwrap())
}

#[cfg(any(desktop, target_os = "ios", target_os = "android"))]
fn queue_opened_files(app: &tauri::AppHandle, files: Vec<String>) {
    if files.is_empty() {
        return;
    }
    app.state::<OpenedFiles>().0.lock().unwrap().extend(files);
    let _ = app.emit("files-opened", ());
}

#[cfg(desktop)]
fn grant_desktop_document(app: &tauri::AppHandle, path: &std::path::Path) -> bool {
    // Grant only supported regular files delivered by native open/drop events.
    // Do not open dropped folders or grant their descendants.
    desktop_document_path(path).is_some_and(|path| app.fs_scope().allow_file(&path).is_ok())
}

#[cfg(desktop)]
fn desktop_document_path(path: &std::path::Path) -> Option<std::path::PathBuf> {
    if !path.is_absolute() || !document_links::supported_document(path) {
        return None;
    }
    let canonical = path.canonicalize().ok()?;
    (canonical.is_file() && document_links::supported_document(&canonical)).then_some(canonical)
}

#[cfg(all(test, desktop))]
#[test]
fn desktop_open_accepts_regular_documents_not_folders_or_other_files() {
    let directory = std::env::temp_dir().join(format!("yomu-open-test-{}", std::process::id()));
    std::fs::create_dir(&directory).unwrap();
    let document = directory.join("日本語の資料 #1.MD");
    let other = directory.join("other.png");
    let folder = directory.join("folder.md");
    std::fs::write(&document, b"# fixture").unwrap();
    std::fs::write(&other, b"not a document").unwrap();
    std::fs::create_dir(&folder).unwrap();

    let url = tauri::Url::from_file_path(&document).unwrap();
    assert_eq!(desktop_document_path(&url.to_file_path().unwrap()), Some(document.canonicalize().unwrap()));
    assert!(desktop_document_path(&other).is_none());
    assert!(desktop_document_path(&folder).is_none());
    assert!(desktop_document_path(std::path::Path::new("relative.md")).is_none());
    std::fs::remove_dir_all(directory).unwrap();
}

#[cfg(target_os = "android")]
struct AndroidDocumentPlugin(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
#[tauri::command]
async fn android_open_documents(
    plugin: State<'_, AndroidDocumentPlugin>,
    syntax_only: Option<bool>,
) -> Result<serde_json::Value, String> {
    plugin
        .0
        .run_mobile_plugin_async("openDocuments", serde_json::json!({ "syntaxOnly": syntax_only.unwrap_or(false) }))
        .await
        .map_err(|error| error.to_string())
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn android_read_syntax(
    plugin: State<'_, AndroidDocumentPlugin>,
    uri: String,
) -> Result<serde_json::Value, String> {
    plugin
        .0
        .run_mobile_plugin_async("readSyntax", serde_json::json!({ "uri": uri }))
        .await
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_read_syntax(_uri: String) -> Option<()> {
    None
}

#[cfg(target_os = "android")]
#[tauri::command]
fn android_document_info(
    plugin: State<'_, AndroidDocumentPlugin>,
    uri: String,
    remember: Option<bool>,
    include_metadata: Option<bool>,
) -> Result<serde_json::Value, String> {
    plugin
        .0
        .run_mobile_plugin("documentInfo", serde_json::json!({ "uri": uri, "remember": remember.unwrap_or(false),
            "includeMetadata": include_metadata.unwrap_or(false) }))
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_open_documents() -> Option<()> {
    None
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_document_info(_uri: String, _remember: Option<bool>, _include_metadata: Option<bool>) -> Option<()> {
    None
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn android_relative_image(
    plugin: State<'_, AndroidDocumentPlugin>,
    uri: String,
    name: String,
    parts: Option<Vec<String>>,
) -> Result<serde_json::Value, String> {
    let operation = if parts.is_some() { "readRelativeImage" } else { "chooseImageFolder" };
    plugin
        .0
        .run_mobile_plugin_async(operation, serde_json::json!({
            "uri": uri, "name": name, "parts": parts.unwrap_or_default()
        }))
        .await
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_relative_image() -> Option<()> {
    None
}

#[cfg(target_os = "android")]
fn android_document_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("android-document")
        .setup(|app, api| {
            let handle = api.register_android_plugin(
                "local.markdownviewer",
                "AndroidDocumentPlugin",
            )?;
            app.manage(AndroidDocumentPlugin(handle));
            Ok(())
        })
        .build()
}

#[cfg(not(target_os = "android"))]
fn android_document_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("android-document").build()
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn translate_document_status(
    plugin: State<'_, AndroidDocumentPlugin>,
) -> Result<serde_json::Value, String> {
    plugin.0.run_mobile_plugin_async("translateDocumentStatus", serde_json::json!({}))
        .await.map_err(|error| error.to_string())
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
#[tauri::command]
async fn translate_document_status() -> serde_json::Value {
    serde_json::json!({ "status": apple_translation::status().await })
}

#[cfg(not(any(target_os = "android", target_os = "macos", target_os = "ios")))]
#[tauri::command]
fn translate_document_status() -> serde_json::Value {
    serde_json::json!({ "status": "unavailable" })
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn translate_document_blocks(
    plugin: State<'_, AndroidDocumentPlugin>,
    texts: Vec<String>,
) -> Result<serde_json::Value, String> {
    plugin.0.run_mobile_plugin_async("translateDocumentBlocks", serde_json::json!({ "texts": texts }))
        .await.map_err(|error| error.to_string())
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
#[tauri::command]
async fn translate_document_blocks(texts: Vec<String>) -> Result<serde_json::Value, String> {
    let texts = apple_translation::translate(texts).await?;
    Ok(serde_json::json!({ "texts": texts }))
}

#[cfg(not(any(target_os = "android", target_os = "macos", target_os = "ios")))]
#[tauri::command]
fn translate_document_blocks() -> Result<serde_json::Value, String> {
    Err("unsupported".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OpenedFiles::default())
        .manage(document_links::LinkRoots::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .plugin(android_document_plugin())
        .invoke_handler(tauri::generate_handler![translate_document_status, translate_document_blocks, opened_files, android_open_documents, android_read_syntax, android_document_info, android_relative_image, document_links::read_linked_document, document_links::read_linked_image, document_links::open_preview_url])
        .build(tauri::generate_context!())
        .expect("error while building Tauri application")
        .run(|app, event| {
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            if let tauri::RunEvent::Opened { urls } = &event {
                #[cfg(target_os = "macos")]
                let files = urls
                    .iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .filter(|path| grant_desktop_document(app, path))
                    .filter_map(|path| path.into_os_string().into_string().ok())
                    .collect();
                #[cfg(not(target_os = "macos"))]
                let files = urls
                    .iter()
                    .filter(|url| matches!(url.scheme(), "file" | "content"))
                    .map(ToString::to_string)
                    .collect();
                queue_opened_files(app, files);
            }
            #[cfg(desktop)]
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }),
                ..
            } = &event
            {
                if label == "main" {
                    let files = paths
                        .iter()
                        .filter(|path| grant_desktop_document(app, path))
                        .filter_map(|path| path.to_str().map(str::to_owned))
                        .collect();
                    queue_opened_files(app, files);
                }
            }
        });
}
