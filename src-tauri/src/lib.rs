mod document_links;

use std::sync::Mutex;

use tauri::{Emitter, Manager};

#[cfg(target_os = "android")]
use tauri::State;

#[derive(Default)]
struct OpenedFiles(Mutex<Vec<tauri::Url>>);

#[tauri::command]
fn opened_files(app: tauri::AppHandle) -> Vec<tauri::Url> {
    std::mem::take(&mut *app.state::<OpenedFiles>().0.lock().unwrap())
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
) -> Result<serde_json::Value, String> {
    plugin
        .0
        .run_mobile_plugin("documentInfo", serde_json::json!({ "uri": uri, "remember": remember.unwrap_or(false) }))
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_open_documents() -> Option<()> {
    None
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_document_info(_uri: String, _remember: Option<bool>) -> Option<()> {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OpenedFiles::default())
        .manage(document_links::LinkRoots::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .plugin(android_document_plugin())
        .invoke_handler(tauri::generate_handler![opened_files, android_open_documents, android_read_syntax, android_document_info, android_relative_image, document_links::read_linked_document, document_links::read_linked_image, document_links::open_preview_url])
        .build(tauri::generate_context!())
        .expect("error while building Tauri application")
        .run(|app, event| {
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            if let tauri::RunEvent::Opened { urls } = event {
                app.state::<OpenedFiles>()
                    .0
                    .lock()
                    .unwrap()
                    .extend(urls.iter().cloned());
                let _ = app.emit("files-opened", urls);
            }
        });
}
