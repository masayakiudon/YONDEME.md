use std::sync::Mutex;

use tauri::{Emitter, Manager};

#[derive(Default)]
struct OpenedFiles(Mutex<Vec<tauri::Url>>);

#[tauri::command]
fn opened_files(app: tauri::AppHandle) -> Vec<tauri::Url> {
    std::mem::take(&mut *app.state::<OpenedFiles>().0.lock().unwrap())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OpenedFiles::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![opened_files])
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
