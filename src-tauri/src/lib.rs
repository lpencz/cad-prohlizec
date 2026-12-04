// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Nativní obal aplikace (Tauri 2). Veškerá logika prohlížeče je ve webové
// části; zde se jen registrují pluginy a předávají soubory otevřené
// z průzkumníka / „Otevřít v…“.

use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// Soubory předané aplikaci při spuštění nebo za běhu (asociace přípon).
#[derive(Default)]
struct PendingFiles(Mutex<Vec<String>>);

fn is_drawing(path: &str) -> bool {
    let lower = path.to_lowercase();
    lower.ends_with(".dwg") || lower.ends_with(".dxf") || lower.starts_with("content://")
}

/// Vrátí (a vyprázdní) seznam souborů čekajících na otevření.
#[tauri::command]
fn startup_files(state: tauri::State<'_, PendingFiles>) -> Vec<String> {
    let mut files = state.0.lock().unwrap();
    std::mem::take(&mut *files)
}

/// Přidá soubory do fronty a oznámí webové části, že má frontu vyzvednout.
fn queue_files(app: &tauri::AppHandle, files: Vec<String>) {
    if files.is_empty() {
        return;
    }
    app.state::<PendingFiles>().0.lock().unwrap().extend(files);
    let _ = app.emit("files-opened", ());
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Argumenty příkazové řádky (Windows: dvojklik na .dwg/.dxf)
    let args: Vec<String> = std::env::args().skip(1).filter(|a| is_drawing(a)).collect();

    let mut builder = tauri::Builder::default();

    // Musí být první plugin: druhá instance předá argumenty první a hned skončí.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files: Vec<String> = argv.into_iter().skip(1).filter(|a| is_drawing(a)).collect();
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            queue_files(app, files);
        }));
    }

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_cadhost::init())
        .manage(PendingFiles(Mutex::new(args)))
        .invoke_handler(tauri::generate_handler![startup_files])
        .build(tauri::generate_context!())
        .expect("chyba při spuštění aplikace");

    app.run(|_handle, _event| {
        // Android/macOS: soubor otevřený z jiné aplikace („Otevřít v…“) za běhu
        #[cfg(any(target_os = "android", target_os = "ios", target_os = "macos"))]
        if let tauri::RunEvent::Opened { urls } = &_event {
            let files = urls
                .iter()
                .map(|u| {
                    if u.scheme() == "file" {
                        u.to_file_path().map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|_| u.to_string())
                    } else {
                        u.to_string()
                    }
                })
                .collect();
            queue_files(_handle, files);
        }
    });
}
