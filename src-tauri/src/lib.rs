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
fn android_document_name(
    plugin: State<'_, AndroidDocumentPlugin>,
    uri: String,
) -> Result<Option<String>, String> {
    let response: serde_json::Value = plugin
        .0
        .run_mobile_plugin("displayName", serde_json::json!({ "uri": uri }))
        .map_err(|error| error.to_string())?;
    Ok(response
        .get("name")
        .and_then(serde_json::Value::as_str)
        .filter(|name| !name.is_empty())
        .map(str::to_owned))
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn android_document_name(_uri: String) -> Option<String> {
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
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(android_document_plugin())
        .invoke_handler(tauri::generate_handler![opened_files, android_document_name])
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
