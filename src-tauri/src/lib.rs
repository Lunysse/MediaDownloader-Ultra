pub mod commands;
pub mod config;
pub mod download_manager;
pub mod drag;
pub mod models;
pub mod security;
pub mod services;
pub mod utils;

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

use crate::commands::{authorize_local_path, AppState};

fn build_media_response(
    app: &tauri::AppHandle,
    req: http::Request<Vec<u8>>,
) -> http::Response<Vec<u8>> {
    let uri = req.uri().to_string();
    let parsed = match url::Url::parse(&uri) {
        Ok(u) => u,
        Err(_) => {
            return http::Response::builder()
                .status(400)
                .body(b"URL invalida".to_vec())
                .unwrap();
        }
    };

    let raw_path = parsed
        .query_pairs()
        .find(|(k, _)| k == "path")
        .map(|(_, v)| v.into_owned())
        .unwrap_or_default();

    let state = app.state::<AppState>();
    let Some(path) = authorize_local_path(&state, &raw_path) else {
        return http::Response::builder()
            .status(403)
            .body(b"Acceso denegado".to_vec())
            .unwrap();
    };

    let Ok(mut file) = File::open(&path) else {
        return http::Response::builder()
            .status(404)
            .body(b"Archivo no encontrado".to_vec())
            .unwrap();
    };
    let file_size = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mime = mime_guess::from_path(&path)
        .first_or_octet_stream()
        .to_string();

    if req.method() == http::Method::HEAD || req.method() == http::Method::OPTIONS {
        return http::Response::builder()
            .status(200)
            .header("Content-Type", mime)
            .header("Accept-Ranges", "bytes")
            .header("Content-Length", file_size.to_string())
            .body(Vec::new())
            .unwrap();
    }

    let max_chunk: u64 = 2 * 1024 * 1024;
    if let Some(range_hdr) = req.headers().get("range").and_then(|v| v.to_str().ok()) {
        if let Some(spec) = range_hdr.strip_prefix("bytes=") {
            let mut parts = spec.split('-');
            let start = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            let requested_end = parts
                .next()
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or_else(|| (start + max_chunk - 1).min(file_size.saturating_sub(1)));
            let end = requested_end.min(file_size.saturating_sub(1));

            if start < file_size && start <= end {
                let len = ((end - start) + 1) as usize;
                let mut buf = vec![0u8; len];
                if file.seek(SeekFrom::Start(start)).is_ok() && file.read_exact(&mut buf).is_ok() {
                    return http::Response::builder()
                        .status(206)
                        .header("Content-Type", mime)
                        .header("Accept-Ranges", "bytes")
                        .header("Content-Range", format!("bytes {start}-{end}/{file_size}"))
                        .header("Content-Length", len.to_string())
                        .body(buf)
                        .unwrap();
                }
            }
        }
    }

    // Si el archivo supera 2 MB y llegó sin cabecera Range, devolver primer bloque 206 para no disparar RAM
    if file_size > max_chunk {
        let len = max_chunk as usize;
        let mut buf = vec![0u8; len];
        if file.read_exact(&mut buf).is_ok() {
            return http::Response::builder()
                .status(206)
                .header("Content-Type", mime)
                .header("Accept-Ranges", "bytes")
                .header("Content-Range", format!("bytes 0-{}/{file_size}", max_chunk - 1))
                .header("Content-Length", len.to_string())
                .body(buf)
                .unwrap();
        }
    }

    let mut all = Vec::new();
    let _ = file.read_to_end(&mut all);
    http::Response::builder()
        .status(200)
        .header("Content-Type", mime)
        .header("Accept-Ranges", "bytes")
        .header("Content-Length", all.len().to_string())
        .body(all)
        .unwrap()
}

pub fn run() {
    let app_state = AppState::new();

    tauri::Builder::default()
        .manage(app_state)
        .register_uri_scheme_protocol("media", |ctx, req| {
            build_media_response(ctx.app_handle(), req)
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let state = app.state::<AppState>();
            state.dm.attach_app_handle(handle.clone());

            // System Tray nativo en Rust (sin MediaDownloader.cs ni procesos extra)
            let show_item = MenuItem::with_id(app, "show", "Abrir MediaDownloader", true, None::<&str>)?;
            let folder_item = MenuItem::with_id(app, "folder", "Carpeta de Descargas", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &folder_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("MediaDownloader Ultra (Rust + Tauri v2)")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "folder" => {
                        let st = app.state::<AppState>();
                        let dir = st.config.get_download_dir();
                        #[cfg(target_os = "windows")]
                        {
                            let _ = std::process::Command::new("explorer.exe").arg(dir).spawn();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app);

            if let Some(w) = app.get_webview_window("main") {
                let _ = w.maximize();
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                // Cierre limpio de la aplicación nativa
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_initial_state,
            commands::check_for_updates_cmd,
            commands::download_and_install_update_cmd,
            commands::update_ytdlp_cmd,
            commands::open_trusted_release_url,
            commands::inspect_media,
            commands::download_youtube,
            commands::download_tiktok_cmd,
            commands::download_spotify,
            commands::download_twitter_cmd,
            commands::create_shareable_twitter_gif_cmd,
            commands::download_facebook,
            commands::download_instagram_cmd,
            commands::download_generic,
            commands::convert_video_to_gif_cmd,
            commands::cancel_job,
            commands::clear_history,
            commands::delete_history_item,
            commands::update_config,
            commands::update_platform_dir_cmd,
            commands::pick_folder_cmd,
            commands::pick_video_file_cmd,
            commands::authorize_dropped_media_cmd,
            commands::alune_probe_video_cmd,
            commands::alune_export_cmd,
            commands::open_folder,
            commands::open_file,
            commands::start_file_drag,
            commands::save_remote_image,
            commands::x_auth_status,
            commands::x_auth_cookie,
            commands::x_auth_logout,
            commands::fb_auth_status,
            commands::fb_auth_cookie,
            commands::fb_auth_logout,
            commands::ig_auth_status,
            commands::ig_auth_cookie,
            commands::ig_auth_logout,
            commands::get_instagram_highlight_items_cmd,
            commands::submit_suggestion,
            commands::get_suggestions
        ])
        .run(tauri::generate_context!())
        .expect("Error ejecutando MediaDownloader Ultra");
}
