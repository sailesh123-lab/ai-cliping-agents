#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::Path;
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
fn check_local_service() -> serde_json::Value {
    serde_json::json!({
        "service_url": "http://127.0.0.1:8000/api/health",
        "mode": "local-fastapi"
    })
}

#[tauri::command]
fn open_exported_video(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err("Exported video file does not exist.".to_string());
    }
    if target.extension().and_then(|e| e.to_str()) != Some("mp4") {
        return Err("Only exported MP4 files may be opened directly.".to_string());
    }
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            check_local_service,
            open_exported_video
        ])
        .run(tauri::generate_context!())
        .expect("error while running AI Clip Studio desktop application");
}
