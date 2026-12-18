use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;

type Job = mpsc::SyncSender<Result<Vec<String>, String>>;

static BUSY: AtomicBool = AtomicBool::new(false);

extern "C" {
    fn yondeme_apple_translation_status(
        context: *mut c_void,
        callback: extern "C" fn(*mut c_void, i32),
    );
    fn yondeme_translate_en_ja(
        input: *const u8,
        length: usize,
        context: *mut c_void,
        callback: extern "C" fn(*mut c_void, *const u8, usize, i32),
    );
}

extern "C" fn complete(context: *mut c_void, bytes: *const u8, length: usize, status: i32) {
    // The Swift bridge calls once; bytes are owned by Swift for this call only.
    let sender = unsafe { Box::from_raw(context.cast::<Job>()) };
    let data = if length == 0 || bytes.is_null() {
        &[]
    } else {
        unsafe { std::slice::from_raw_parts(bytes, length) }
    };
    let result = if status == 0 {
        serde_json::from_slice(data).map_err(|_| "TRANSLATION_FAILED".to_owned())
    } else {
        Err(std::str::from_utf8(data)
            .unwrap_or("TRANSLATION_FAILED")
            .to_owned())
    };
    BUSY.store(false, Ordering::Release);
    let _ = sender.send(result);
}

#[cfg(target_os = "macos")]
fn os_supports_translation() -> bool {
    // Don't enter the Swift ABI on pre-Swift-runtime systems. The executable
    // weak-links the translation/runtime libraries so older macOS can still
    // run the document viewer.
    let output = std::process::Command::new("/usr/bin/sw_vers")
        .arg("-productVersion")
        .output();
    output
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| {
            let version = std::str::from_utf8(&output.stdout).ok()?;
            version.trim().split('.').next()?.parse::<u32>().ok()
        })
        .is_some_and(|major| major >= 15)
}

#[cfg(target_os = "ios")]
fn os_supports_translation() -> bool {
    // Swift runtime is already available on the application's minimum iOS.
    // The Swift bridge handles the Translation framework availability check.
    true
}

extern "C" fn complete_status(context: *mut c_void, status: i32) {
    let sender = unsafe { Box::from_raw(context.cast::<mpsc::SyncSender<i32>>()) };
    let _ = sender.send(status);
}

pub async fn status() -> &'static str {
    if !os_supports_translation() {
        return "unavailable";
    }
    let (sender, receiver) = mpsc::sync_channel(1);
    let context = Box::into_raw(Box::new(sender)).cast();
    unsafe { yondeme_apple_translation_status(context, complete_status) };
    match tauri::async_runtime::spawn_blocking(move || receiver.recv()).await {
        Ok(Ok(2)) => "available",
        Ok(Ok(1)) => "downloadable",
        _ => "unavailable",
    }
}

pub async fn translate(texts: Vec<String>) -> Result<Vec<String>, String> {
    if !os_supports_translation() {
        return Err("TRANSLATION_UNAVAILABLE".to_owned());
    }
    if texts.is_empty() {
        return Ok(texts);
    }
    let input = serde_json::to_vec(&texts).map_err(|_| "TRANSLATION_FAILED".to_owned())?;
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("TRANSLATION_BUSY".to_owned());
    }
    let (sender, receiver) = mpsc::sync_channel(1);
    let context = Box::into_raw(Box::new(sender)).cast();
    // Swift copies the bytes synchronously, and takes ownership of the callback
    // context until it produces the final result.
    unsafe { yondeme_translate_en_ja(input.as_ptr(), input.len(), context, complete) };
    tauri::async_runtime::spawn_blocking(move || {
        receiver.recv().map_err(|_| "TRANSLATION_FAILED".to_owned())?
    })
    .await
    .map_err(|_| "TRANSLATION_FAILED".to_owned())?
}
