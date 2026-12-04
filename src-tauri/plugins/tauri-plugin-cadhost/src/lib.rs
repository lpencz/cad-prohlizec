// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Nativní doplněk CAD prohlížeče. Na Androidu předává volání do Kotlinu
// (android/src/main/java/CadHostPlugin.kt); na ostatních platformách
// příkazy vrací chybu „nepodporováno“ (desktop používá plugin dialog + fs).

use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PendingUris {
    pub uris: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PickedDocument {
    /// null = uživatel výběr zrušil
    pub uri: Option<String>,
    #[serde(default)]
    pub persisted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedCopy {
    pub path: String,
    pub name: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UriArgs {
    uri: String,
}

#[cfg(target_os = "android")]
struct CadHost<R: Runtime>(PluginHandle<R>);

#[cfg(not(target_os = "android"))]
const UNSUPPORTED: &str = "cadhost: dostupné jen na Androidu";

#[cfg(target_os = "android")]
fn handle<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<tauri::State<'_, CadHost<R>>, String> {
    app.try_state::<CadHost<R>>().ok_or_else(|| "cadhost není inicializován".to_string())
}

#[tauri::command]
async fn take_pending_uris<R: Runtime>(_app: tauri::AppHandle<R>) -> Result<PendingUris, String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("takePendingUris", ()).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    Ok(PendingUris::default())
}

#[tauri::command]
async fn open_document<R: Runtime>(_app: tauri::AppHandle<R>) -> Result<PickedDocument, String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("openDocument", ()).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    Err(UNSUPPORTED.into())
}

#[tauri::command]
async fn copy_to_cache<R: Runtime>(_app: tauri::AppHandle<R>, uri: String) -> Result<CachedCopy, String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("copyToCache", UriArgs { uri }).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = UriArgs { uri };
        Err(UNSUPPORTED.into())
    }
}

#[tauri::command]
async fn release_uri<R: Runtime>(_app: tauri::AppHandle<R>, uri: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("releaseUri", UriArgs { uri }).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = uri;
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPath {
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PrepareArgs {
    name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveArgs {
    path: String,
    name: String,
    mime: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SavedDocument {
    /// null = uživatel ukládání zrušil
    pub uri: Option<String>,
    pub name: Option<String>,
}

/// Cesta k dočasnému souboru exportu v mezipaměti aplikace.
#[tauri::command]
async fn prepare_export<R: Runtime>(_app: tauri::AppHandle<R>, name: String) -> Result<ExportPath, String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("prepareExport", PrepareArgs { name }).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = PrepareArgs { name };
        Err(UNSUPPORTED.into())
    }
}

/// Dialog „Uložit“ (SAF) a zkopírování dočasného souboru do vybraného dokumentu.
#[tauri::command]
async fn save_document<R: Runtime>(
    _app: tauri::AppHandle<R>,
    path: String,
    name: String,
    mime: String,
) -> Result<SavedDocument, String> {
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?
            .0
            .run_mobile_plugin("saveDocument", SaveArgs { path, name, mime })
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = SaveArgs { path, name, mime };
        Err(UNSUPPORTED.into())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PrintArgs {
    path: String,
    name: String,
    paper: String,
    landscape: bool,
}

/// Systémový tisk PDF (Android PrintManager).
#[tauri::command]
async fn print_pdf<R: Runtime>(
    _app: tauri::AppHandle<R>,
    path: String,
    name: String,
    paper: String,
    landscape: bool,
) -> Result<(), String> {
    let args = PrintArgs { path, name, paper, landscape };
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("printPdf", args).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = args;
        Err(UNSUPPORTED.into())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImmersiveArgs {
    on: bool,
}

/// Celá obrazovka na Androidu: skryje stavový a navigační pruh (immersive režim).
#[tauri::command]
async fn set_immersive<R: Runtime>(_app: tauri::AppHandle<R>, on: bool) -> Result<(), String> {
    let args = ImmersiveArgs { on };
    #[cfg(target_os = "android")]
    {
        return handle(&_app)?.0.run_mobile_plugin("setImmersive", args).map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = args;
        Err(UNSUPPORTED.into())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("cadhost")
        .invoke_handler(tauri::generate_handler![
            take_pending_uris,
            open_document,
            copy_to_cache,
            release_uri,
            prepare_export,
            save_document,
            print_pdf,
            set_immersive
        ])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                let h = _api.register_android_plugin("cz.cadprohlizec.cadhost", "CadHostPlugin")?;
                _app.manage(CadHost(h));
            }
            Ok(())
        })
        .build()
}
