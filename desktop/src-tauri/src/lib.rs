//! Bromoil's Tauri core: the window, the engine host process, and the
//! narrow file commands the webview needs. Everything else — the interface,
//! the session, the menus — is the TypeScript app in `desktop/src`.

pub mod catalog;
pub mod files;
pub mod framing;
pub mod host;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State};

use host::HostManager;

struct AppState {
    host: Arc<HostManager>,
    sidecars: files::SidecarStore,
    thumbs: files::ThumbCache,
    catalog: catalog::CatalogState,
    /// Paths from the command line (open-with) not yet taken by the webview.
    launch_paths: Mutex<Vec<String>>,
}

fn reply_bytes(reply: host::Reply) -> Response {
    match reply {
        Ok((header, payload)) => {
            // Keep only what the webview reads: ok + result/error.
            let h = if header["ok"] == json!(true) {
                json!({"ok": true, "result": header["result"]})
            } else {
                json!({"ok": false, "error": header["error"]})
            };
            Response::new(framing::encode(&h, &payload))
        }
        Err(e) => Response::new(framing::encode(&e.to_header(), &[])),
    }
}

fn timeout_of(ms: Option<u64>) -> Duration {
    Duration::from_millis(ms.unwrap_or(120_000).clamp(1_000, 3_600_000))
}

/// One host request. The reply is the protocol's framing (header + pixels) as
/// one binary response; `src/host/client.ts` splits it.
#[tauri::command]
async fn host_request(
    state: State<'_, AppState>,
    method: String,
    params: Value,
    timeout_ms: Option<u64>,
) -> Result<Response, String> {
    let reply = state.host.request(&method, params, Vec::new(), timeout_of(timeout_ms)).await;
    Ok(reply_bytes(reply))
}

/// A request that carries a binary payload (an image to write). The body is a
/// frame: `{method, params, timeout_ms?}` + payload.
#[tauri::command]
async fn host_request_upload(state: State<'_, AppState>, request: Request<'_>) -> Result<Response, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("host_request_upload takes a raw body".into());
    };
    let (header, payload) = framing::decode_one(bytes)?;
    let method = header["method"].as_str().ok_or("missing method")?.to_string();
    let params = header.get("params").cloned().unwrap_or(json!({}));
    let timeout = timeout_of(header.get("timeout_ms").and_then(Value::as_u64));
    let reply = state.host.request(&method, params, payload.to_vec(), timeout).await;
    Ok(reply_bytes(reply))
}

#[tauri::command]
fn host_state(state: State<'_, AppState>) -> Value {
    state.host.state()
}

#[tauri::command]
fn host_diagnostics(state: State<'_, AppState>) -> Value {
    state.host.diagnostics()
}

#[tauri::command]
async fn host_restart(state: State<'_, AppState>, device: Option<i32>) -> Result<(), String> {
    let host = Arc::clone(&state.host);
    tauri::async_runtime::spawn(async move { host.restart_with_device(device).await });
    Ok(())
}

#[tauri::command]
fn catalog_roots(state: State<'_, AppState>) -> Result<Vec<catalog::RootRow>, String> {
    state.catalog.roots()
}

#[tauri::command]
fn catalog_add_root(app: AppHandle, state: State<'_, AppState>, path: String) -> Result<i64, String> {
    let p = PathBuf::from(&path);
    catalog::ensure_root(&p)?;
    let id = state.catalog.add_root(&p)?;
    catalog::spawn_scan(app, Arc::clone(&state.catalog), Some(id));
    Ok(id)
}

#[tauri::command]
fn catalog_facets(state: State<'_, AppState>) -> Result<Value, String> {
    state.catalog.facets()
}

#[tauri::command]
fn catalog_collections(state: State<'_, AppState>) -> Result<Vec<catalog::CollectionRow>, String> {
    state.catalog.collections()
}

#[tauri::command]
fn catalog_create_collection(state: State<'_, AppState>, name: String) -> Result<i64, String> {
    state.catalog.create_collection(&name)
}

#[tauri::command]
fn catalog_delete_collection(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.catalog.delete_collection(id)
}

#[tauri::command]
fn catalog_collection_add(state: State<'_, AppState>, id: i64, photos: Vec<i64>) -> Result<usize, String> {
    state.catalog.collection_add(id, &photos)
}

#[tauri::command]
fn catalog_collection_remove(state: State<'_, AppState>, id: i64, photos: Vec<i64>) -> Result<usize, String> {
    state.catalog.collection_remove(id, &photos)
}

#[tauri::command]
fn catalog_remove_root(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.catalog.remove_root(id)
}

#[tauri::command]
fn catalog_relink(state: State<'_, AppState>, id: i64, path: String) -> Result<i64, String> {
    state.catalog.relink(id, &path)
}

#[tauri::command]
fn catalog_remove_photo(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.catalog.remove_photo(id)
}

#[tauri::command]
fn catalog_remove_missing(state: State<'_, AppState>, root_id: Option<i64>) -> Result<usize, String> {
    state.catalog.remove_missing(root_id)
}

#[tauri::command]
fn catalog_scan(app: AppHandle, state: State<'_, AppState>, root_id: Option<i64>) -> Result<(), String> {
    catalog::spawn_scan(app, Arc::clone(&state.catalog), root_id);
    Ok(())
}

#[tauri::command]
fn catalog_query(state: State<'_, AppState>, query: catalog::CatalogQuery) -> Result<Value, String> {
    let (photos, total) = state.catalog.query(&query)?;
    Ok(json!({"photos": photos, "total": total}))
}

#[tauri::command]
fn catalog_thumb(app: AppHandle, state: State<'_, AppState>, id: i64) -> Result<tauri::ipc::Response, String> {
    let bytes = state.catalog.thumb_bytes(&app, id)?.unwrap_or_default();
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn catalog_store_thumb(app: AppHandle, state: State<'_, AppState>, id: i64, format: String, data_b64: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_b64.as_bytes())
        .map_err(|e| format!("thumbnail: {e}"))?;
    if bytes.len() > 4 * 1024 * 1024 {
        return Err("thumbnail is larger than 4 MiB".into());
    }
    state.catalog.store_thumb(&app, id, &format, &bytes)
}

#[tauri::command]
fn catalog_set_marks(state: State<'_, AppState>, paths: Vec<String>, rating: Option<i64>, flag: Option<String>) -> Result<usize, String> {
    state.catalog.set_marks(&paths, rating, flag.as_deref())
}

#[tauri::command]
fn catalog_marks(state: State<'_, AppState>, paths: Vec<String>) -> Result<Value, String> {
    let marks = state.catalog.marks(&paths)?;
    let mut out = serde_json::Map::new();
    for (path, (rating, flag)) in marks {
        out.insert(path, json!({"rating": rating, "flag": flag}));
    }
    Ok(Value::Object(out))
}

#[tauri::command]
async fn list_images(dir: String) -> Result<Vec<files::Entry>, String> {
    tauri::async_runtime::spawn_blocking(move || files::list_images(&PathBuf::from(dir)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn expand_paths(paths: Vec<String>) -> Vec<files::Entry> {
    tauri::async_runtime::spawn_blocking(move || files::expand(&paths))
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn sidecar_load(state: State<'_, AppState>, image: String) -> Result<Option<Value>, String> {
    let dir = state.sidecars.dir.clone();
    Ok(tauri::async_runtime::spawn_blocking(move || {
        files::SidecarStore { dir }.load_fast(&PathBuf::from(image))
    })
    .await
    .map_err(|e| e.to_string())?)
}

#[tauri::command]
async fn sidecar_load_many(state: State<'_, AppState>, paths: Vec<String>) -> Result<Value, String> {
    let dir = state.sidecars.dir.clone();
    let value = tauri::async_runtime::spawn_blocking(move || {
        let store = files::SidecarStore { dir };
        let mut out = serde_json::Map::new();
        for path in paths {
            if let Some(v) = store.load_own(Path::new(&path)) {
                out.insert(path, v);
            }
        }
        Value::Object(out)
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(value)
}

#[tauri::command]
async fn sidecar_save(state: State<'_, AppState>, image: String, sidecar: Value, size: Option<u64>) -> Result<String, String> {
    let dir = state.sidecars.dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let store = files::SidecarStore { dir };
        store.save_with_size(&PathBuf::from(image), &sidecar, size).map(|p| p.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn sidecar_path(state: State<'_, AppState>, image: String) -> String {
    state.sidecars.path_for(&PathBuf::from(image)).display().to_string()
}

#[tauri::command]
async fn sidecar_remove(state: State<'_, AppState>, image: String) -> Result<(), String> {
    let dir = state.sidecars.dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        files::SidecarStore { dir }.remove(&PathBuf::from(image))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn thumb_cache_read(state: State<'_, AppState>, path: String, size: Option<u64>, mtime_ns: Option<String>) -> Result<tauri::ipc::Response, String> {
    let dir = state.thumbs.dir.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let stamp = files::FileStamp { size, mtime_ns };
        files::ThumbCache { dir }.load_stamped(&PathBuf::from(path), Some(&stamp)).unwrap_or_default()
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
async fn thumb_cache_write(state: State<'_, AppState>, path: String, data_b64: String, size: Option<u64>, mtime_ns: Option<String>) -> Result<(), String> {
    let dir = state.thumbs.dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data_b64.as_bytes())
            .map_err(|e| format!("thumbnail cache: {e}"))?;
        let stamp = files::FileStamp { size, mtime_ns };
        files::ThumbCache { dir }.store_stamped(&PathBuf::from(path), &bytes, Some(&stamp)).map(|_| ())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Small JSON documents the app keeps beside its sidecars (export recipes, a
/// folder's order). `name` is a bare file name inside `<app data>/<area>/`.
#[tauri::command]
async fn store_read(app: AppHandle, area: String, name: String) -> Result<Option<Value>, String> {
    let p = store_path(&app, &area, &name)?;
    tauri::async_runtime::spawn_blocking(move || {
        Ok(std::fs::read(&p).ok().and_then(|b| serde_json::from_slice(&b).ok()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn store_write(app: AppHandle, area: String, name: String, value: Value) -> Result<(), String> {
    let p = store_path(&app, &area, &name)?;
    tauri::async_runtime::spawn_blocking(move || {
        files::write_atomic(&p, &serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn store_path(app: &AppHandle, area: &str, name: &str) -> Result<PathBuf, String> {
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) && !s.starts_with('.');
    if !ok(area) || !ok(name) {
        return Err("bad store name".into());
    }
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(area).join(name))
}

#[tauri::command]
async fn path_exists(path: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || PathBuf::from(path).exists())
        .await
        .unwrap_or(false)
}

/// Make an export folder (and its parents). Only absolute paths.
#[tauri::command]
async fn ensure_dir(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() {
        return Err(format!("{path} is not absolute"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&p).map_err(|e| format!("{}: {e}", p.display()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn take_launch_paths(state: State<'_, AppState>) -> Vec<String> {
    std::mem::take(&mut *state.launch_paths.lock().unwrap())
}

#[tauri::command]
fn app_paths(app: AppHandle, state: State<'_, AppState>) -> Value {
    let p = app.path();
    json!({
        "appData": p.app_data_dir().map(|d| d.display().to_string()).unwrap_or_default(),
        "sidecars": state.sidecars.dir.display().to_string(),
        "logs": p.app_log_dir().map(|d| d.display().to_string()).unwrap_or_default(),
        "home": p.home_dir().map(|d| d.display().to_string()).unwrap_or_default(),
        "pictures": p.picture_dir().map(|d| d.display().to_string()).unwrap_or_default(),
        "os": std::env::consts::OS,
        "version": app.package_info().version.to_string(),
    })
}

fn file_args(argv: &[String]) -> Vec<String> {
    argv.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter(|a| PathBuf::from(a).exists())
        .cloned()
        .collect()
}

pub fn run() {
    let mut builder = tauri::Builder::default();

    // Single instance first, as the plugin requires: a second launch (a file
    // opened from the file manager) hands its paths to the running window.
    #[cfg(any(target_os = "linux", windows))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let paths = file_args(&argv);
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if !paths.is_empty() {
                let _ = app.emit("open-paths", paths);
            }
        }));
    }

    builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("bromoil".into()),
                    }),
                ])
                .max_file_size(4 * 1024 * 1024)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            // Decorations are owned by tauri.conf.json (frameless Safelight
            // chrome). The plugin's default flags restore the old `decorated`
            // value from disk and would put a native title bar back on top.
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED
                        | tauri_plugin_window_state::StateFlags::VISIBLE
                        | tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let app_data = app.path().app_data_dir()?;
            let sidecar_dir = app_data.join("Sidecars");
            let thumb_dir = app_data.join("Cache").join("Thumbs");
            let host = HostManager::new(handle.clone());
            let argv: Vec<String> = std::env::args().collect();
            let catalog = Arc::new(catalog::Catalog::open(app.handle()).expect("the catalog cannot be opened"));
            log::info!("catalog: {}", catalog.path().display());
            app.manage(AppState {
                host: Arc::clone(&host),
                sidecars: files::SidecarStore { dir: sidecar_dir },
                thumbs: files::ThumbCache { dir: thumb_dir },
                catalog,
                launch_paths: Mutex::new(file_args(&argv)),
            });
            log::info!("Bromoil {} starting on {}", app.package_info().version, std::env::consts::OS);
            // The Safelight chrome is frameless; enforce it after plugins have
            // restored window state so a stale decorated flag cannot win.
            if let Some(win) = app.get_webview_window("main") {
                let before = win.is_decorated();
                let _ = win.set_decorations(false);
                log::info!("window decorations: configured={before:?} enforced={:?}", win.is_decorated());
            }
            tauri::async_runtime::spawn(async move { host.start().await });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    let host = Arc::clone(&window.state::<AppState>().host);
                    tauri::async_runtime::block_on(async move { host.shutdown().await });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            host_request,
            host_request_upload,
            host_state,
            host_diagnostics,
            host_restart,
            catalog_roots,
            catalog_facets,
            catalog_collections,
            catalog_create_collection,
            catalog_delete_collection,
            catalog_collection_add,
            catalog_collection_remove,
            catalog_add_root,
            catalog_remove_root,
            catalog_relink,
            catalog_remove_photo,
            catalog_remove_missing,
            catalog_scan,
            catalog_query,
            catalog_thumb,
            catalog_store_thumb,
            catalog_set_marks,
            catalog_marks,
            list_images,
            expand_paths,
            sidecar_load,
            sidecar_load_many,
            sidecar_save,
            sidecar_path,
            sidecar_remove,
            thumb_cache_read,
            thumb_cache_write,
            store_read,
            store_write,
            take_launch_paths,
            path_exists,
            ensure_dir,
            app_paths,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bromoil");
}
