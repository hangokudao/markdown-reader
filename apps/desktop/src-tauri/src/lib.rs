mod filesystem;
mod path_guard;

use filesystem::{choose_root, list_directory, read_markdown, save_markdown, AppState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            choose_root,
            list_directory,
            read_markdown,
            save_markdown
        ])
        .run(tauri::generate_context!())
        .expect("Tauri application failed to start");
}
