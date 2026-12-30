#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Deliberately no custom commands and no plugins: the UI has no path to the host.
fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running DeckBox");
}
