use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use chrono::Utc;
use reqwest::Client;
use serde_json::{json, Value};
use subtle::ConstantTimeEq;
use tauri::State;

use crate::config::AppConfigState;
use crate::download_manager::DownloadManager;
use crate::drag::{canonical_drag_path, perform_os_file_drag};
use crate::models::{
    normalize_audio_format, AluneExportReq, FacebookDownloadReq, GenericDownloadReq,
    InstagramDownloadReq, SpotifyDownloadReq, SuggestionItem, TikTokDownloadReq,
    TwitterDownloadReq, YouTubeDownloadReq,
};
use crate::security::{
    build_safe_http_client, is_dangerous_magic_bytes, is_path_inside_dirs, sanitize_path,
    validate_ffmpeg_timestamp, validate_url, verify_safe_media_bytes, verify_safe_media_file,
    SAFE_UPLOAD_VIDEO_EXTENSIONS,
};
use crate::services::alune::{
    probe_video_metadata, run_alune_export, AluneExportOpts, AluneVideoMeta,
};
use crate::services::facebook::{
    download_facebook_media, fb_session_public, get_facebook_info, load_fb_session,
    logout_fb_session, save_fb_cookie_session, FacebookDownloadOpts,
};
use crate::services::generic::get_generic_web_info;
use crate::services::gif::{convert_video_to_gif, GifOptions};
use crate::services::instagram::{
    download_instagram, get_highlight_items, get_instagram_info, load_ig_session,
    logout_ig_session, save_cookie_session_value, InstagramDownloadOpts,
};
use crate::services::spotify::{
    download_spotify_track, get_spotify_details, SpotifyDownloadOpts,
};
use crate::services::tiktok::{download_tiktok, get_tiktok_info, TikTokDownloadOpts};
use crate::services::twitter::{
    create_shareable_gif_link, download_twitter, get_twitter_info, load_x_session,
    logout_x_session, save_x_cookie_session, x_session_public, TwitterDownloadOpts,
};
use crate::services::updater::{
    check_for_updates, current_app_version, download_and_install_update, github_issues_url,
    is_trusted_update_url, update_ytdlp_binary, UpdateCheckResult, YtDlpUpdateResult,
};
use crate::services::ytdlp::{
    cleanup_stale_staging_dirs, get_youtube_info, move_file_to_dir, remove_dir_with_retry,
    run_ytdlp_download, stream_direct_http_to_file, DirectStreamOpts, TempStagingDir,
    YtDlpDownloadOpts,
};
use crate::utils::sanitize_filename;

const MAX_GIF_UPLOAD_BYTES: usize = 250 * 1024 * 1024;
const MAX_IMAGE_DOWNLOAD_BYTES: usize = 25 * 1024 * 1024;

pub struct AppState {
    pub config: Arc<AppConfigState>,
    pub dm: Arc<DownloadManager>,
    pub http: Client,
    pub authorized_editor_files: RwLock<HashSet<PathBuf>>,
}

impl AppState {
    pub fn new() -> Self {
        let config = Arc::new(AppConfigState::load());
        cleanup_stale_staging_dirs(&config.temp_dir);
        let dm = Arc::new(DownloadManager::new(config.clone()));
        let http = build_safe_http_client();
        Self {
            config,
            dm,
            http,
            authorized_editor_files: RwLock::new(HashSet::new()),
        }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

fn resolve_out_dir_for(
    state: &AppState,
    platform: &str,
    requested: Option<&str>,
) -> Result<PathBuf, String> {
    let platform_default = state.config.get_platform_dir(platform);
    let resolved = match requested {
        Some(p) if !p.trim().is_empty() => sanitize_path(p, &platform_default)?,
        _ => platform_default,
    };
    let _ = fs::create_dir_all(&resolved);
    Ok(resolved)
}

#[cfg(target_os = "windows")]
fn clean_windows_explorer_path(p: &Path) -> Result<String, String> {
    let raw = p.to_string_lossy().replace('/', "\\");
    let stripped = raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string();
    if stripped.contains('"') || stripped.contains('\0') {
        return Err("Ruta inválida para el Explorador de Windows.".to_string());
    }
    Ok(stripped)
}

pub fn authorize_local_path(state: &AppState, raw: &str) -> Option<PathBuf> {
    let p = PathBuf::from(raw);
    let is_editor_authorized = state
        .authorized_editor_files
        .read()
        .map(|guard| {
            guard.contains(&p)
                || guard
                    .iter()
                    .any(|allowed| allowed.to_string_lossy().eq_ignore_ascii_case(raw.trim()))
        })
        .unwrap_or(false);
    if is_editor_authorized
        || is_path_inside_dirs(&p, &state.config.allowed_media_dirs())
        || state.dm.is_in_history(&p)
    {
        Some(p)
    } else {
        None
    }
}

#[tauri::command]
pub fn get_initial_state(state: State<'_, AppState>) -> Value {
    json!({
        "appVersion": current_app_version(),
        "isPortable": state.config.is_portable,
        "githubIssuesUrl": github_issues_url(),
        "history": state.dm.history(),
        "jobs": state.dm.jobs(),
        "config": {
            "downloadDir": state.config.get_download_dir().to_string_lossy(),
            "maxConcurrent": state.dm.max_concurrent(),
            "platformDirs": state.config.get_platform_dirs_map(),
            "customPlatformDirs": state.config.get_custom_platform_dirs_map()
        }
    })
}

#[tauri::command]
pub async fn check_for_updates_cmd(
    state: State<'_, AppState>,
) -> Result<UpdateCheckResult, String> {
    check_for_updates(&state.http, state.config.is_portable).await
}

#[tauri::command]
pub async fn download_and_install_update_cmd(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    sha256: String,
    latest_version: String,
) -> Result<Value, String> {
    download_and_install_update(
        app,
        &state.config.updates_dir,
        download_url,
        sha256,
        latest_version,
    )
    .await?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub async fn update_ytdlp_cmd(state: State<'_, AppState>) -> Result<YtDlpUpdateResult, String> {
    update_ytdlp_binary(&state.http, &state.config).await
}

#[tauri::command]
pub fn open_trusted_release_url(url: String) -> Result<Value, String> {
    let safe_url = is_trusted_update_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer.exe")
            .arg(&safe_url)
            .spawn();
    }
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub async fn inspect_media(
    state: State<'_, AppState>,
    url: String,
    service: Option<String>,
) -> Result<Value, String> {
    let is_generic = matches!(service.as_deref(), Some("generic"));
    let normalized_input = if matches!(service.as_deref(), Some("instagram")) {
        let trimmed = url.trim();
        if !trimmed.starts_with("http://")
            && !trimmed.starts_with("https://")
            && !trimmed.contains('/')
            && !trimmed.contains(' ')
        {
            let handle = trimmed.trim_start_matches('@');
            if !handle.is_empty()
                && handle
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
            {
                format!("https://www.instagram.com/{handle}/")
            } else {
                trimmed.to_string()
            }
        } else {
            trimmed.to_string()
        }
    } else {
        url.clone()
    };

    let clean_url = match validate_url(&normalized_input, is_generic) {
        Ok(u) => u,
        Err(e) => {
            if !is_generic {
                validate_url(&normalized_input, true).map_err(|_| e)?
            } else {
                return Err(e);
            }
        }
    };

    let bins = state.config.binary_paths();
    if is_generic {
        get_generic_web_info(&state.http, &bins, &clean_url).await
    } else if clean_url.contains("tiktok.com") || matches!(service.as_deref(), Some("tiktok")) {
        get_tiktok_info(&state.http, &bins, &clean_url).await
    } else if clean_url.contains("spotify.com") {
        get_spotify_details(&state.http, &clean_url).await
    } else if clean_url.contains("twitter.com")
        || clean_url.contains("x.com")
        || clean_url.contains("t.co")
        || clean_url.contains("fxtwitter.com")
        || clean_url.contains("vxtwitter.com")
        || clean_url.contains("fixupx.com")
    {
        get_twitter_info(&state.http, &bins, &state.config, &clean_url).await
    } else if clean_url.contains("facebook.com")
        || clean_url.contains("fb.watch")
        || clean_url.contains("fb.com")
        || matches!(service.as_deref(), Some("facebook"))
    {
        get_facebook_info(&state.http, &bins, &state.config, &clean_url).await
    } else if clean_url.contains("instagram.com") || matches!(service.as_deref(), Some("instagram")) {
        let sess = load_ig_session(&state.config);
        get_instagram_info(&state.http, &bins, &clean_url, sess.session_id.as_deref()).await
    } else if clean_url.contains("youtube.com")
        || clean_url.contains("youtu.be")
        || clean_url.contains("youtube-nocookie.com")
    {
        get_youtube_info(&state.http, &bins, &clean_url).await
    } else {
        get_generic_web_info(&state.http, &bins, &clean_url).await
    }
}

#[tauri::command]
pub fn download_youtube(
    state: State<'_, AppState>,
    req: YouTubeDownloadReq,
) -> Result<Value, String> {
    let clean_url = validate_url(&req.url, false)?;
    let output_dir = resolve_out_dir_for(&state, "youtube", req.output_dir.as_deref())?;
    let mode = if req.mode.as_deref() == Some("audio") { "audio" } else { "video" }.to_string();
    let quality = req.quality.unwrap_or_else(|| "best".to_string());
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let title = req.title.unwrap_or_else(|| "Video de YouTube".to_string());
    let cover = req.thumbnail;

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "youtube",
        &mode,
        Some(quality.clone()),
        Some(if mode == "audio" { audio_format.clone() } else { "mp4".into() }),
        cover.clone(),
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    tauri::async_runtime::spawn(async move {
        let res = run_ytdlp_download(
            &bins,
            YtDlpDownloadOpts {
                url: clean_url,
                mode: mode.clone(),
                quality: quality.clone(),
                audio_format: audio_format.clone(),
                output_dir,
                embed_thumbnail: mode == "audio",
                no_check_certs: false,
                cookies_file: None,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;
        finish_job(dm, &job.id, title, None, &format!("youtube_{mode}"), quality, if mode == "audio" { audio_format } else { "mp4".into() }, cover, res, "¡Descarga de YouTube completada!");
    });

    Ok(json!({ "success": true, "message": "Descarga de YouTube iniciada.", "jobId": job_id }))
}

#[tauri::command]
pub fn download_tiktok_cmd(
    state: State<'_, AppState>,
    req: TikTokDownloadReq,
) -> Result<Value, String> {
    let clean_url = validate_url(&req.url, false)?;
    let safe_direct = match req.direct_media_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };
    let output_dir = resolve_out_dir_for(&state, "tiktok", req.output_dir.as_deref())?;
    let mode = if req.mode.as_deref() == Some("audio") { "audio" } else { "video" }.to_string();
    let quality = req.quality.unwrap_or_else(|| "best".to_string());
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let title = req.title.unwrap_or_else(|| "Video de TikTok".to_string());
    let cover = req.thumbnail;

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "tiktok",
        &mode,
        Some(quality.clone()),
        Some(if mode == "audio" { audio_format.clone() } else { "mp4".into() }),
        cover.clone(),
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let http = state.http.clone();
    tauri::async_runtime::spawn(async move {
        let res = download_tiktok(
            &http,
            &bins,
            TikTokDownloadOpts {
                url: clean_url,
                mode: mode.clone(),
                quality: quality.clone(),
                audio_format: audio_format.clone(),
                title: title.clone(),
                direct_media_url: safe_direct,
                output_dir,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;
        finish_job(dm, &job.id, title, None, &format!("tiktok_{mode}"), quality, if mode == "audio" { audio_format } else { "mp4".into() }, cover, res, "¡TikTok descargado sin marca de agua!");
    });

    Ok(json!({ "success": true, "message": "Descarga de TikTok iniciada.", "jobId": job_id }))
}

#[tauri::command]
pub fn download_spotify(
    state: State<'_, AppState>,
    req: SpotifyDownloadReq,
) -> Result<Value, String> {
    let output_dir = resolve_out_dir_for(&state, "spotify", req.output_dir.as_deref())?;
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let temp_dir = state.config.temp_dir.clone();

    let tracks = if let Some(list) = req.tracks {
        if list.is_empty() {
            return Err("Lista de canciones vacía.".to_string());
        }
        list
    } else if let Some(t) = req.track {
        vec![t]
    } else {
        return Err("Debes seleccionar al menos una pista.".to_string());
    };

    let count = tracks.len();
    let sem = state.dm.batch_semaphore();
    for track in tracks {
        let dm = state.dm.clone();
        let bins = state.config.binary_paths();
        let http = state.http.clone();
        let out_c = output_dir.clone();
        let temp_c = temp_dir.clone();
        let fmt_c = audio_format.clone();
        let sem_c = sem.clone();

        tauri::async_runtime::spawn(async move {
            let _permit = sem_c.acquire_owned().await.ok();
            let full_title = format!("{} - {}", track.artist, track.name);
            let (job, cancel_rx) = dm.create_job(
                full_title,
                "spotify",
                "audio",
                Some("320 kbps (HD)".into()),
                Some(fmt_c.clone()),
                track.cover.clone(),
            );
            let res = download_spotify_track(
                &http,
                &bins,
                SpotifyDownloadOpts {
                    track: &track,
                    audio_format: &fmt_c,
                    output_dir: &out_c,
                    temp_dir: &temp_c,
                },
                dm.clone(),
                &job.id,
                cancel_rx,
            )
            .await;
            finish_job(
                dm,
                &job.id,
                track.name,
                Some(track.artist),
                "spotify",
                "320 kbps (Alta fidelidad)".into(),
                fmt_c,
                track.cover,
                res,
                "¡Pista de Spotify completada!",
            );
        });
    }

    Ok(json!({ "success": true, "message": format!("Spotify encolado ({count} pista(s))") }))
}

#[tauri::command]
pub fn download_twitter_cmd(
    state: State<'_, AppState>,
    req: TwitterDownloadReq,
) -> Result<Value, String> {
    let clean_url = validate_url(&req.url, false)?;
    let safe_direct = match req.direct_media_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };
    let safe_q_urls = match req.quality_urls {
        Some(map) => {
            let mut filtered = std::collections::HashMap::new();
            for (k, v) in map {
                if let Ok(clean) = validate_url(&v, true) {
                    filtered.insert(k, clean);
                }
            }
            Some(filtered)
        }
        None => None,
    };
    let output_dir = resolve_out_dir_for(&state, "twitter", req.output_dir.as_deref())?;
    let mode = if req.as_gif == Some(true) || req.mode.as_deref() == Some("gif") {
        "gif".to_string()
    } else if req.mode.as_deref() == Some("audio") {
        "audio".to_string()
    } else {
        "video".to_string()
    };
    let quality = req.quality.unwrap_or_else(|| "best".to_string());
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let title = req.title.unwrap_or_else(|| "Video de X (Twitter)".to_string());
    let cover = req.thumbnail;

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "twitter",
        &mode,
        Some(quality.clone()),
        Some(if mode == "gif" { "gif".into() } else if mode == "audio" { audio_format.clone() } else { "mp4".into() }),
        cover.clone(),
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let http = state.http.clone();
    let temp_dir = state.config.temp_dir.clone();
    let session = load_x_session(&state.config);
    tauri::async_runtime::spawn(async move {
        let res = download_twitter(
            &http,
            &bins,
            TwitterDownloadOpts {
                url: clean_url,
                mode: mode.clone(),
                quality: quality.clone(),
                audio_format: audio_format.clone(),
                title: title.clone(),
                output_dir,
                temp_dir,
                direct_media_url: safe_direct,
                quality_urls: safe_q_urls,
                session,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;
        let fmt = if mode == "gif" { "gif".into() } else if mode == "audio" { audio_format } else { "mp4".into() };
        finish_job(dm, &job.id, title, None, &format!("twitter_{mode}"), quality, fmt, cover, res, "¡Descarga de X finalizada!");
    });

    Ok(json!({ "success": true, "message": "Descarga de X iniciada.", "jobId": job_id }))
}

#[tauri::command]
pub async fn create_shareable_twitter_gif_cmd(
    state: State<'_, AppState>,
    media_url: String,
    title: Option<String>,
) -> Result<Value, String> {
    let bins = state.config.binary_paths();
    let temp_dir = state.config.temp_dir.clone();
    let title_str = title.unwrap_or_else(|| "x_gif".to_string());
    let gif_url = create_shareable_gif_link(
        &state.http,
        &bins,
        &media_url,
        &title_str,
        &temp_dir,
        state.dm.clone(),
    )
    .await?;
    Ok(json!({ "success": true, "gifUrl": gif_url }))
}

#[tauri::command]
pub fn download_facebook(
    state: State<'_, AppState>,
    req: FacebookDownloadReq,
) -> Result<Value, String> {
    let clean_url = validate_url(&req.url, false)?;
    let safe_direct = match req.direct_media_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };
    let output_dir = resolve_out_dir_for(&state, "facebook", req.output_dir.as_deref())?;
    let media_type = req.media_type.clone();
    let is_image = media_type.as_deref() == Some("image");
    let mode = if is_image {
        "image".to_string()
    } else if req.mode.as_deref() == Some("audio") {
        "audio".to_string()
    } else {
        "video".to_string()
    };
    let quality = req.quality.unwrap_or_else(|| "best".to_string());
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let title = req.title.unwrap_or_else(|| "Video de Facebook".to_string());
    let cover = req.thumbnail;

    let fmt_label = if is_image {
        "jpg".into()
    } else if mode == "audio" {
        audio_format.clone()
    } else {
        "mp4".into()
    };

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "facebook",
        &mode,
        Some(quality.clone()),
        Some(fmt_label),
        cover.clone(),
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let http = state.http.clone();
    let temp_dir = state.config.temp_dir.clone();
    let session = load_fb_session(&state.config);
    tauri::async_runtime::spawn(async move {
        let res = download_facebook_media(
            &http,
            &bins,
            FacebookDownloadOpts {
                url: clean_url,
                direct_media_url: safe_direct,
                media_type,
                mode: mode.clone(),
                quality: quality.clone(),
                audio_format: audio_format.clone(),
                title: title.clone(),
                output_dir,
                temp_dir,
                session,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;
        let final_fmt = res
            .as_ref()
            .ok()
            .and_then(|p| p.extension())
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_else(|| {
                if is_image {
                    "jpg".into()
                } else if mode == "audio" {
                    audio_format
                } else {
                    "mp4".into()
                }
            });
        finish_job(
            dm,
            &job.id,
            title,
            None,
            &format!("facebook_{mode}"),
            quality,
            final_fmt,
            cover,
            res,
            "¡Descarga de Facebook completada!",
        );
    });

    Ok(json!({ "success": true, "message": "Descarga de Facebook iniciada.", "jobId": job_id }))
}

#[tauri::command]
pub fn download_instagram_cmd(
    state: State<'_, AppState>,
    req: InstagramDownloadReq,
) -> Result<Value, String> {
    let raw_url = req.url.or_else(|| req.media_url.clone()).unwrap_or_default();
    if raw_url.is_empty() {
        return Err("url o mediaUrl requerido.".to_string());
    }
    let clean_url = validate_url(&raw_url, true)?;
    let safe_media_url = match req.media_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };
    let safe_media_list = req.media_list.map(|list| {
        list.into_iter()
            .filter_map(|mut item| {
                validate_url(&item.url, true).ok().map(|u| {
                    item.url = u;
                    item
                })
            })
            .collect::<Vec<_>>()
    });
    let output_dir = resolve_out_dir_for(&state, "instagram", req.output_dir.as_deref())?;
    let mode = req.mode.unwrap_or_else(|| "single".to_string());
    let title = req.title.unwrap_or_else(|| "Contenido de Instagram".to_string());
    let cover = req.thumbnail;
    let anti_ban = req.anti_ban_mode.unwrap_or_else(|| "safe".to_string());

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "instagram",
        &mode,
        Some("Fiel Original".into()),
        Some(if mode == "carousel_all" { "zip".into() } else { "mp4".into() }),
        cover.clone(),
    );

    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let http = state.http.clone();
    tauri::async_runtime::spawn(async move {
        let res = download_instagram(
            &http,
            &bins,
            InstagramDownloadOpts {
                url: clean_url,
                media_url: safe_media_url,
                mode: mode.clone(),
                title: title.clone(),
                media_list: safe_media_list,
                anti_ban_mode: anti_ban,
                output_dir,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;
        let fmt = res
            .as_ref()
            .ok()
            .and_then(|p| p.extension())
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_else(|| "mp4".to_string());
        finish_job(dm, &job.id, title, None, &format!("instagram_{mode}"), "Fiel Original".into(), fmt, cover, res, "¡Descarga de Instagram finalizada!");
    });

    Ok(json!({ "success": true, "message": "Descarga de Instagram iniciada." }))
}

#[tauri::command]
pub fn download_generic(
    state: State<'_, AppState>,
    req: GenericDownloadReq,
) -> Result<Value, String> {
    let clean_url = validate_url(&req.url, true)?;
    let safe_direct = match req.direct_media_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };
    let output_dir = resolve_out_dir_for(&state, "generic", req.output_dir.as_deref())?;
    let mode = if req.mode.as_deref() == Some("audio") { "audio" } else { "video" }.to_string();
    let quality = req.quality.unwrap_or_else(|| "best".to_string());
    let audio_format = normalize_audio_format(req.audio_format.as_deref());
    let title = req.title.unwrap_or_else(|| "Video Web".to_string());
    let cover = req.thumbnail;
    let target = safe_direct.unwrap_or_else(|| clean_url.clone());

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "generic",
        &mode,
        Some(quality.clone()),
        Some(if mode == "audio" { audio_format.clone() } else { "mp4".into() }),
        cover.clone(),
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let http = state.http.clone();
    let is_direct_mp4 = url::Url::parse(&target)
        .ok()
        .map(|u| {
            let p = u.path().to_lowercase();
            p.ends_with(".mp4") && !p.contains(".m3u8")
        })
        .unwrap_or(false);
    tauri::async_runtime::spawn(async move {
        let mut cancel_rx = cancel_rx;
        let res = if mode == "video" && quality == "best" && is_direct_mp4 {
            let staging = TempStagingDir::new(&dm.config.temp_dir, &job.id);
            let clean = sanitize_filename(&title, "Video_Web", 100);
            let staged_mp4 = staging.path.join(format!("{clean}.mp4"));
            match stream_direct_http_to_file(
                &http,
                DirectStreamOpts {
                    url: &target,
                    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    referer: Some(&clean_url),
                    dest_path: &staged_mp4,
                    max_bytes: 1024 * 1024 * 1024,
                    allow_image: false,
                    label: "Web MP4 Directo",
                    max_percent: 98.0,
                },
                &dm,
                &job.id,
                &mut cancel_rx,
            )
            .await
            {
                Ok(_) => {
                    let moved = move_file_to_dir(&staged_mp4, &output_dir);
                    remove_dir_with_retry(&staging.path).await;
                    moved
                }
                Err(e) if e.contains("cancelada") || e.contains("seguridad") || e.contains("límite") => {
                    remove_dir_with_retry(&staging.path).await;
                    Err(e)
                }
                Err(_) => {
                    remove_dir_with_retry(&staging.path).await;
                    run_ytdlp_download(
                        &bins,
                        YtDlpDownloadOpts {
                            url: clean_url,
                            mode: mode.clone(),
                            quality: quality.clone(),
                            audio_format: audio_format.clone(),
                            output_dir,
                            embed_thumbnail: false,
                            no_check_certs: false,
                            cookies_file: None,
                        },
                        dm.clone(),
                        &job.id,
                        cancel_rx,
                    )
                    .await
                }
            }
        } else {
            run_ytdlp_download(
                &bins,
                YtDlpDownloadOpts {
                    url: target,
                    mode: mode.clone(),
                    quality: quality.clone(),
                    audio_format: audio_format.clone(),
                    output_dir,
                    embed_thumbnail: false,
                    no_check_certs: false,
                    cookies_file: None,
                },
                dm.clone(),
                &job.id,
                cancel_rx,
            )
            .await
        };
        finish_job(dm, &job.id, title, None, &format!("generic_{mode}"), quality, if mode == "audio" { audio_format } else { "mp4".into() }, cover, res, "¡Descarga web finalizada!");
    });

    Ok(json!({ "success": true, "message": "Descarga web iniciada.", "jobId": job_id }))
}

fn decode_header_val(headers: &tauri::http::HeaderMap, key: &str) -> Option<String> {
    let raw = headers.get(key)?.to_str().ok()?.trim();
    if raw.is_empty() {
        return None;
    }
    let decoded: String = url::form_urlencoded::parse(format!("v={raw}").as_bytes())
        .next()
        .map(|(_, v)| v.into_owned())
        .unwrap_or_else(|| raw.to_string());
    if decoded.is_empty() { None } else { Some(decoded) }
}

/// Recibe el video local como cuerpo binario crudo (ArrayBuffer) vía Tauri IPC sin serialización JSON pesada.
#[tauri::command]
pub fn convert_video_to_gif_cmd(
    state: State<'_, AppState>,
    req: tauri::ipc::Request<'_>,
) -> Result<Value, String> {
    let headers = req.headers();
    let mut uploaded_path: Option<PathBuf> = None;
    let mut local_source_path: Option<PathBuf> = None;
    let mut title = decode_header_val(headers, "x-title").unwrap_or_else(|| "Animacion_GIF".to_string());

    if let Some(raw_local) = decode_header_val(headers, "x-local-file-path") {
        let resolved = authorize_local_path(&state, &raw_local)
            .ok_or_else(|| "Acceso denegado: el archivo de video está fuera de rutas autorizadas.".to_string())?;
        verify_safe_media_file(&resolved, false, false)?;
        if title == "Animacion_GIF" {
            if let Some(stem) = resolved.file_stem() {
                title = stem.to_string_lossy().to_string();
            }
        }
        local_source_path = Some(resolved);
    }

    if local_source_path.is_none() {
        if let tauri::ipc::InvokeBody::Raw(bytes) = req.body() {
            if !bytes.is_empty() {
                if bytes.len() > MAX_GIF_UPLOAD_BYTES {
                    return Err("El archivo de video excede el límite permitido de 250 MB.".to_string());
                }
                if let Some(reason) = is_dangerous_magic_bytes(bytes) {
                    return Err(format!("Archivo bloqueado por seguridad anti-malware: {reason}."));
                }
                let orig = decode_header_val(headers, "x-file-name").unwrap_or_else(|| "upload.mp4".to_string());
                let raw_ext = Path::new(&orig)
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "mp4".to_string());
                if !SAFE_UPLOAD_VIDEO_EXTENSIONS.contains(&raw_ext.as_str()) {
                    return Err(format!(
                        "Extensión de video '.{raw_ext}' no permitida para conversión a GIF."
                    ));
                }
                if let Some(stem) = Path::new(&orig).file_stem() {
                    title = stem.to_string_lossy().to_string();
                }
                let _ = fs::create_dir_all(&state.config.upload_temp_dir);
                let dest = state
                    .config
                    .upload_temp_dir
                    .join(format!("upload_{}.{}", Utc::now().timestamp_millis(), raw_ext));
                fs::write(&dest, bytes).map_err(|e| format!("Error guardando video temporal: {e}"))?;
                uploaded_path = Some(dest);
            }
        }
    }

    let video_url = match decode_header_val(headers, "x-video-url") {
        Some(u) => Some(validate_url(&u, true)?),
        None => None,
    };

    if local_source_path.is_none() && uploaded_path.is_none() && video_url.is_none() {
        return Err("Debes arrastrar un video, subir un archivo o ingresar una URL.".to_string());
    }

    let quality = decode_header_val(headers, "x-quality").unwrap_or_else(|| "medium".to_string());
    let start_time_raw = decode_header_val(headers, "x-start-time").unwrap_or_else(|| "00:00:00".to_string());
    let start_time = validate_ffmpeg_timestamp(&start_time_raw)?;
    let duration = decode_header_val(headers, "x-duration")
        .and_then(|d| d.parse::<u32>().ok())
        .unwrap_or(10)
        .clamp(1, 60);
    let output_dir = state.config.get_platform_dir("gif");
    let temp_dir = state.config.temp_dir.clone();

    let (job, cancel_rx) = state.dm.create_job(
        title.clone(),
        "gif",
        "gif",
        Some(quality.clone()),
        Some("gif".into()),
        None,
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    let delete_source_after = uploaded_path.is_some() || (local_source_path.is_none() && video_url.is_some());
    tauri::async_runtime::spawn(async move {
        let src_res = if let Some(p) = local_source_path {
            Ok(p)
        } else if let Some(p) = uploaded_path {
            Ok(p)
        } else if let Some(u) = video_url {
            run_ytdlp_download(
                &bins,
                YtDlpDownloadOpts {
                    url: u,
                    mode: "video".into(),
                    quality: "best".into(),
                    audio_format: "mp3".into(),
                    output_dir: temp_dir,
                    embed_thumbnail: false,
                    no_check_certs: false,
                    cookies_file: None,
                },
                dm.clone(),
                &job.id,
                cancel_rx.clone(),
            )
            .await
        } else {
            Err("Sin video de origen".to_string())
        };

        let final_res = match src_res {
            Ok(src) => {
                let gif = convert_video_to_gif(
                    &bins,
                    GifOptions {
                        input_path: src.clone(),
                        output_dir,
                        quality: quality.clone(),
                        start_time,
                        duration,
                        base_name: title.clone(),
                    },
                    dm.clone(),
                    &job.id,
                    cancel_rx,
                )
                .await;
                if delete_source_after {
                    let _ = fs::remove_file(&src);
                }
                gif
            }
            Err(e) => Err(e),
        };

        finish_job(dm, &job.id, title, None, "custom_gif", format!("GIF ({quality})"), "gif".into(), None, final_res, "¡GIF animado generado con éxito!");
    });

    Ok(json!({ "success": true, "message": "Conversión a GIF iniciada.", "jobId": job_id }))
}

#[tauri::command]
pub fn cancel_job(state: State<'_, AppState>, job_id: String) -> Result<Value, String> {
    if state.dm.cancel_job(&job_id) {
        Ok(json!({ "success": true }))
    } else {
        Err("Trabajo no encontrado o ya finalizado.".to_string())
    }
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>) -> Value {
    state.dm.clear_history()
}

#[tauri::command]
pub fn delete_history_item(state: State<'_, AppState>, id: String) -> Value {
    state.dm.delete_history_item(&id)
}

#[tauri::command]
pub fn update_config(
    state: State<'_, AppState>,
    download_dir: Option<String>,
    max_concurrent: Option<usize>,
) -> Result<Value, String> {
    if let Some(dir) = download_dir.filter(|d| !d.trim().is_empty()) {
        let clean = sanitize_path(&dir, &state.config.default_download_dir)?;
        state.config.set_download_dir(clean)?;
    }
    if let Some(mc) = max_concurrent {
        state.dm.set_max_concurrent(mc);
    }
    Ok(json!({
        "success": true,
        "config": {
            "downloadDir": state.config.get_download_dir().to_string_lossy(),
            "maxConcurrent": state.dm.max_concurrent(),
            "platformDirs": state.config.get_platform_dirs_map(),
            "customPlatformDirs": state.config.get_custom_platform_dirs_map()
        }
    }))
}

#[tauri::command]
pub fn update_platform_dir_cmd(
    state: State<'_, AppState>,
    platform: String,
    dir: Option<String>,
) -> Result<Value, String> {
    let clean = match dir.filter(|d| !d.trim().is_empty()) {
        Some(d) => Some(sanitize_path(&d, &state.config.default_download_dir)?),
        None => None,
    };
    let map = state.config.set_platform_dir(&platform, clean)?;
    Ok(json!({
        "success": true,
        "config": {
            "downloadDir": state.config.get_download_dir().to_string_lossy(),
            "maxConcurrent": state.dm.max_concurrent(),
            "platformDirs": map,
            "customPlatformDirs": state.config.get_custom_platform_dirs_map()
        }
    }))
}

/// Abre el diálogo nativo de selección de carpeta de Windows (sin ventana de consola y con soporte UTF-8 Base64 para tildes/ñ).
#[tauri::command]
pub async fn pick_folder_cmd(initial_dir: Option<String>) -> Result<Value, String> {
    #[cfg(target_os = "windows")]
    {
        use base64::Engine as _;
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let init = initial_dir.unwrap_or_default();
        let selected = tokio::task::spawn_blocking(move || -> Result<Option<String>, String> {
            let init_b64 = base64::engine::general_purpose::STANDARD.encode(init.as_bytes());
            let ps_script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $initPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('{init_b64}')); \
                 $owner = New-Object System.Windows.Forms.Form; \
                 $owner.TopMost = $true; \
                 $owner.StartPosition = 'CenterScreen'; \
                 $dlg = New-Object System.Windows.Forms.FolderBrowserDialog; \
                 $dlg.Description = 'Selecciona la carpeta donde guardar las descargas'; \
                 $dlg.UseDescriptionForTitle = $true; \
                 $dlg.ShowNewFolderButton = $true; \
                 if ($initPath -ne '' -and (Test-Path -LiteralPath $initPath)) {{ $dlg.SelectedPath = $initPath }}; \
                 $res = $dlg.ShowDialog($owner); \
                 $owner.Dispose(); \
                 if ($res -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) {{ \
                   Write-Output ([System.Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($dlg.SelectedPath))) \
                 }}"
            );

            let output = std::process::Command::new("powershell.exe")
                .args(["-NoProfile", "-STA", "-Command", &ps_script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("No se pudo abrir el selector de carpetas: {e}"))?;

            let b64 = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if b64.is_empty() {
                return Ok(None);
            }
            let decoded = base64::engine::general_purpose::STANDARD
                .decode(&b64)
                .map_err(|e| format!("Error decodificando ruta seleccionada: {e}"))?;
            let path_str = String::from_utf8(decoded)
                .map_err(|e| format!("Ruta UTF-8 inválida: {e}"))?;
            if path_str.trim().is_empty() {
                Ok(None)
            } else {
                Ok(Some(path_str))
            }
        })
        .await
        .map_err(|e| format!("Error en selector de carpeta: {e}"))??;

        Ok(json!({ "success": true, "selected": selected }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = initial_dir;
        Ok(json!({ "success": true, "selected": Value::Null }))
    }
}

#[tauri::command]
pub async fn pick_video_file_cmd(state: State<'_, AppState>) -> Result<Value, String> {
    #[cfg(target_os = "windows")]
    {
        use base64::Engine as _;
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let init = state.config.get_platform_dir("alune").to_string_lossy().to_string();
        let selected = tokio::task::spawn_blocking(move || -> Result<Option<String>, String> {
            let init_b64 = base64::engine::general_purpose::STANDARD.encode(init.as_bytes());
            let ps_script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $initPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('{init_b64}')); \
                 $owner = New-Object System.Windows.Forms.Form; \
                 $owner.TopMost = $true; \
                 $owner.StartPosition = 'CenterScreen'; \
                 $dlg = New-Object System.Windows.Forms.OpenFileDialog; \
                 $dlg.Title = 'Seleccionar video para editar en Alune Studio'; \
                 $dlg.Filter = 'Videos (*.mp4;*.mkv;*.mov;*.webm;*.avi;*.m4v;*.flv)|*.mp4;*.mkv;*.mov;*.webm;*.avi;*.m4v;*.flv'; \
                 if ($initPath -ne '' -and (Test-Path -LiteralPath $initPath)) {{ $dlg.InitialDirectory = $initPath }}; \
                 $res = $dlg.ShowDialog($owner); \
                 $owner.Dispose(); \
                 if ($res -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.FileName) {{ \
                   Write-Output ([System.Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($dlg.FileName))) \
                 }}"
            );

            let output = std::process::Command::new("powershell.exe")
                .args(["-NoProfile", "-STA", "-Command", &ps_script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("No se pudo abrir el selector de videos: {e}"))?;

            let b64 = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if b64.is_empty() {
                return Ok(None);
            }
            let decoded = base64::engine::general_purpose::STANDARD
                .decode(&b64)
                .map_err(|e| format!("Error decodificando ruta seleccionada: {e}"))?;
            let path_str = String::from_utf8(decoded)
                .map_err(|e| format!("Ruta UTF-8 inválida: {e}"))?;
            if path_str.trim().is_empty() {
                Ok(None)
            } else {
                Ok(Some(path_str))
            }
        })
        .await
        .map_err(|e| format!("Error en selector de video: {e}"))??;

        if let Some(ref raw_path) = selected {
            let p = PathBuf::from(raw_path);
            verify_safe_media_file(&p, false, false)?;
            if let Ok(mut guard) = state.authorized_editor_files.write() {
                guard.insert(p);
            }
        }

        Ok(json!({ "success": true, "selected": selected }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = state;
        Ok(json!({ "success": true, "selected": Value::Null }))
    }
}

#[tauri::command]
pub fn authorize_dropped_media_cmd(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Value, String> {
    let mut authorized = Vec::new();
    let mut rejected = 0usize;

    for raw in paths.into_iter().take(24) {
        let p = PathBuf::from(raw.trim());
        let ext_ok = p
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| SAFE_UPLOAD_VIDEO_EXTENSIONS.contains(&e.to_lowercase().as_str()))
            .unwrap_or(false);

        if ext_ok && p.is_file() && verify_safe_media_file(&p, false, false).is_ok() {
            if let Ok(mut guard) = state.authorized_editor_files.write() {
                guard.insert(p.clone());
            }
            authorized.push(p.to_string_lossy().to_string());
        } else {
            rejected += 1;
        }
    }

    if authorized.is_empty() && rejected > 0 {
        return Err("Solo se permiten archivos de video válidos y seguros (.mp4, .mkv, .mov, .webm, .avi).".to_string());
    }

    Ok(json!({ "success": true, "paths": authorized, "rejected": rejected }))
}

#[tauri::command]
pub async fn alune_probe_video_cmd(
    state: State<'_, AppState>,
    file_path: String,
) -> Result<AluneVideoMeta, String> {
    let resolved = authorize_local_path(&state, &file_path)
        .ok_or_else(|| "Acceso denegado: selecciona el archivo desde Alune o descargas.".to_string())?;
    verify_safe_media_file(&resolved, false, false)?;
    let bins = state.config.binary_paths();
    probe_video_metadata(&bins, &resolved).await
}

#[tauri::command]
pub fn alune_export_cmd(
    state: State<'_, AppState>,
    req: AluneExportReq,
) -> Result<Value, String> {
    let resolved_input = authorize_local_path(&state, &req.input_path)
        .ok_or_else(|| "Acceso denegado: video origen fuera de rutas autorizadas.".to_string())?;
    verify_safe_media_file(&resolved_input, false, false)?;

    let output_dir = resolve_out_dir_for(&state, "alune", req.output_dir.as_deref())?;
    let operation = req
        .operation
        .unwrap_or_else(|| "trim".to_string())
        .to_lowercase();
    let video_format = req.video_format.unwrap_or_else(|| "mp4".to_string());
    let audio_format = req.audio_format.unwrap_or_else(|| "mp3".to_string());
    let quality = req.quality.unwrap_or_else(|| "copy".to_string());
    let fps = req.fps.unwrap_or_else(|| "original".to_string());
    let title = req
        .title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            resolved_input
                .file_stem()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "Alune_Edit".to_string())
        });

    let start_sec = req.start_sec.unwrap_or(0.0).max(0.0);
    let end_sec = req.end_sec.unwrap_or(0.0);

    let mode_label = match operation.as_str() {
        "mute" => "mute",
        "split" => "split",
        "audio_only" => "audio",
        "gif" => "gif",
        _ => "trim",
    };
    let display_fmt = if operation == "gif" {
        "gif".to_string()
    } else if operation == "audio_only" {
        audio_format.clone()
    } else {
        video_format.clone()
    };

    let (job, cancel_rx) = state.dm.create_job(
        format!("Alune · {title}"),
        "alune",
        mode_label,
        Some(quality.clone()),
        Some(display_fmt),
        None,
    );

    let job_id = job.id.clone();
    let dm = state.dm.clone();
    let bins = state.config.binary_paths();
    tauri::async_runtime::spawn(async move {
        let export_res = run_alune_export(
            &bins,
            AluneExportOpts {
                input_path: resolved_input,
                output_dir,
                title: title.clone(),
                operation: operation.clone(),
                video_format: video_format.clone(),
                audio_format: audio_format.clone(),
                quality: quality.clone(),
                fps: fps.clone(),
                start_sec,
                end_sec,
            },
            dm.clone(),
            &job.id,
            cancel_rx,
        )
        .await;

        match export_res {
            Ok(out) => {
                if let Some(audio_path) = out.secondary_audio_path {
                    if verify_safe_media_file(&audio_path, false, true).is_ok() {
                        dm.add_to_history(DownloadManager::build_history_item(
                            format!("{title} (Pista Audio)"),
                            None,
                            "alune_audio",
                            Some(quality.clone()),
                            Some(out.audio_ext.clone()),
                            audio_path,
                            None,
                        ));
                    }
                }
                let q_label = if operation == "audio_only" {
                    "Audio extraído".to_string()
                } else {
                    format!("{quality} · {fps}fps")
                };
                finish_job(
                    dm,
                    &job.id,
                    title,
                    None,
                    &format!("alune_{mode_label}"),
                    q_label,
                    out.video_ext,
                    None,
                    Ok(out.primary_path),
                    "¡Exportación de Alune Studio completada!",
                );
            }
            Err(e) => {
                finish_job(
                    dm,
                    &job.id,
                    title,
                    None,
                    &format!("alune_{mode_label}"),
                    quality,
                    video_format,
                    None,
                    Err(e),
                    "",
                );
            }
        }
    });

    Ok(json!({ "success": true, "message": "Renderizado en Alune Studio iniciado.", "jobId": job_id }))
}

#[tauri::command]
pub fn open_folder(state: State<'_, AppState>, path: Option<String>) -> Result<Value, String> {
    let target = path
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| state.config.get_download_dir().to_string_lossy().to_string());
    let mut resolved = authorize_local_path(&state, &target)
        .ok_or_else(|| "Acceso denegado: carpeta fuera de descargas.".to_string())?;

    if !resolved.exists() {
        // Si es una carpeta de menú recién creada o configurada, créala antes de abrirla
        let is_known_dir = state
            .config
            .allowed_media_dirs()
            .iter()
            .any(|d| d.to_string_lossy().eq_ignore_ascii_case(&resolved.to_string_lossy()));
        if is_known_dir {
            let _ = fs::create_dir_all(&resolved);
        } else if let Some(parent) = resolved.parent() {
            if parent.exists() && authorize_local_path(&state, &parent.to_string_lossy()).is_some() {
                resolved = parent.to_path_buf();
            } else {
                return Err("La ruta o archivo ya no existe en disco.".to_string());
            }
        } else {
            return Err("La ruta no existe.".to_string());
        }
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let clean = clean_windows_explorer_path(&resolved)?;
        if resolved.is_file() {
            // En Windows, explorer.exe exige /select,"ruta con espacios" (con la comilla DESPUÉS de /select,)
            std::process::Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{clean}\""))
                .spawn()
                .map_err(|e| format!("No se pudo abrir el Explorador: {e}"))?;
        } else {
            std::process::Command::new("explorer.exe")
                .raw_arg(format!("\"{clean}\""))
                .spawn()
                .map_err(|e| format!("No se pudo abrir el Explorador: {e}"))?;
        }
    }
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn open_file(state: State<'_, AppState>, file_path: String) -> Result<Value, String> {
    let resolved = authorize_local_path(&state, &file_path)
        .ok_or_else(|| "Acceso denegado: archivo fuera de descargas.".to_string())?;
    if !resolved.is_file() {
        return Err("El archivo no existe.".to_string());
    }
    // Re-verificar extensión segura y magic bytes antes de abrir con el reproductor predeterminado de Windows
    verify_safe_media_file(&resolved, true, false)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let clean = clean_windows_explorer_path(&resolved)?;
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("\"{clean}\""))
            .spawn()
            .map_err(|e| format!("No se pudo abrir el archivo en el reproductor del sistema: {e}"))?;
    }
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub async fn start_file_drag(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    file_path: String,
) -> Result<Value, String> {
    let resolved = authorize_local_path(&state, &file_path)
        .ok_or_else(|| "Acceso denegado: archivo fuera de descargas.".to_string())?;
    if !resolved.is_file() {
        return Err("El archivo no existe.".to_string());
    }
    let clean_path = canonical_drag_path(&resolved);
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<bool, String>>();

    app.run_on_main_thread(move || {
        let res = perform_os_file_drag(&clean_path);
        let _ = tx.send(res);
    })
    .map_err(|e| format!("No se pudo iniciar arrastre nativo: {e}"))?;

    let dropped = rx
        .await
        .map_err(|_| "El arrastre de archivo se interrumpió inesperadamente.".to_string())??;

    Ok(json!({ "success": true, "dropped": dropped }))
}

fn expand_max_res_image_candidates(primary: &str, fallback: Option<&str>) -> Vec<String> {
    let mut out = Vec::new();
    let mut push_unique = |cand: &str| {
        if let Ok(clean) = validate_url(&cand.replace("&amp;", "&"), true) {
            if !out.iter().any(|x| x == &clean) {
                out.push(clean);
            }
        }
    };

    let clean_primary = primary.replace("&amp;", "&");
    // Spotify CDN: ab67616d00001e02 (300px) / 00004851 (64px) -> intentar 000082c1 (ultra HD) -> 0000b273 (640px)
    if clean_primary.contains("i.scdn.co/image/ab67616d") {
        let prefix = if clean_primary.contains("ab67616d000082c1") {
            Some("ab67616d000082c1")
        } else if clean_primary.contains("ab67616d0000b273") {
            Some("ab67616d0000b273")
        } else if clean_primary.contains("ab67616d00001e02") {
            Some("ab67616d00001e02")
        } else if clean_primary.contains("ab67616d00004851") {
            Some("ab67616d00004851")
        } else {
            None
        };
        if let Some(p) = prefix {
            push_unique(&clean_primary.replace(p, "ab67616d000082c1"));
            push_unique(&clean_primary.replace(p, "ab67616d0000b273"));
        }
    }

    // X (Twitter) CDN: pbs.twimg.com -> pedir variante original sin compresión (?name=orig)
    if let Ok(mut parsed) = url::Url::parse(&clean_primary) {
        if parsed
            .host_str()
            .map(|h| h.eq_ignore_ascii_case("pbs.twimg.com"))
            .unwrap_or(false)
        {
            let has_format = parsed.query_pairs().any(|(k, _)| k == "format");
            let mut pairs: Vec<(String, String)> = parsed
                .query_pairs()
                .filter(|(k, _)| k != "name")
                .map(|(k, v)| (k.into_owned(), v.into_owned()))
                .collect();
            pairs.push(("name".to_string(), "orig".to_string()));
            parsed.query_pairs_mut().clear().extend_pairs(pairs);
            push_unique(parsed.as_str());
            if !has_format && clean_primary.contains(':') {
                if let Some((base, _)) = clean_primary.rsplit_once(':') {
                    if base.starts_with("https://") {
                        push_unique(&format!("{base}:orig"));
                    }
                }
            }
        }
    }

    // YouTube CDN: si piden maxresdefault, añadir sddefault antes del fallback hqdefault
    if (clean_primary.contains("i.ytimg.com/vi/") || clean_primary.contains("img.youtube.com/vi/"))
        && clean_primary.ends_with("/maxresdefault.jpg")
    {
        push_unique(&clean_primary);
        push_unique(&clean_primary.replace("/maxresdefault.jpg", "/sddefault.jpg"));
    }

    push_unique(&clean_primary);
    if let Some(fb) = fallback {
        if !fb.trim().is_empty() {
            push_unique(fb);
        }
    }
    out
}

fn detect_image_extension(content_type: &str, bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return "png";
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "webp";
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return "gif";
    }
    let low = content_type.to_lowercase();
    if low.contains("png") {
        "png"
    } else if low.contains("webp") {
        "webp"
    } else {
        "jpg"
    }
}

#[tauri::command]
pub async fn save_remote_image(
    state: State<'_, AppState>,
    url: String,
    file_name: String,
    platform: Option<String>,
    fallback_url: Option<String>,
) -> Result<Value, String> {
    let candidates = expand_max_res_image_candidates(&url, fallback_url.as_deref());
    if candidates.is_empty() {
        return Err("URL de imagen inválida o no permitida.".to_string());
    }

    let mut fetched: Option<(String, Vec<u8>)> = None;
    let mut last_err = String::from("No se pudo descargar la imagen remota.");

    for cand in candidates {
        let resp = match state
            .http
            .get(&cand)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                last_err = format!("Error descargando imagen: {e}");
                continue;
            }
        };

        if !resp.status().is_success() {
            last_err = format!("No se pudo descargar la imagen remota (HTTP {}).", resp.status().as_u16());
            continue;
        }
        if let Some(len) = resp.content_length() {
            if len as usize > MAX_IMAGE_DOWNLOAD_BYTES {
                last_err = "La imagen remota excede el tamaño máximo permitido (25 MB).".to_string();
                continue;
            }
        }
        let ct = resp
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        match resp.bytes().await {
            Ok(bytes) => {
                if bytes.len() > MAX_IMAGE_DOWNLOAD_BYTES {
                    last_err = "La imagen remota excede el tamaño máximo permitido (25 MB).".to_string();
                    continue;
                }
                if verify_safe_media_bytes(&bytes, true).is_err() {
                    continue;
                }
                fetched = Some((ct, bytes.to_vec()));
                break;
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
    }

    let (content_type, bytes) = fetched.ok_or(last_err)?;
    let ext = detect_image_extension(&content_type, &bytes);

    let out_dir = match platform.as_deref() {
        Some(p) if !p.trim().is_empty() => state.config.get_platform_dir(p),
        _ => state.config.get_download_dir(),
    };
    let _ = fs::create_dir_all(&out_dir);
    let safe_name = sanitize_filename(&file_name, "Imagen_HD", 80);
    let dest = out_dir.join(format!("{safe_name}_{}.{ext}", Utc::now().timestamp_millis()));
    fs::write(&dest, &bytes).map_err(|e| format!("Error guardando imagen: {e}"))?;
    state.dm.add_to_history(DownloadManager::build_history_item(
        safe_name,
        None,
        "image_hd",
        Some("Máx. HD".into()),
        Some(ext.to_string()),
        dest.clone(),
        None,
    ));
    Ok(json!({ "success": true, "filePath": dest.to_string_lossy() }))
}

#[tauri::command]
pub fn x_auth_status(state: State<'_, AppState>) -> Value {
    let sess = load_x_session(&state.config);
    serde_json::to_value(x_session_public(&sess)).unwrap_or_else(|_| json!({ "active": false }))
}

#[tauri::command]
pub fn x_auth_cookie(
    state: State<'_, AppState>,
    auth_token: String,
    ct0: String,
    raw_cookie: Option<String>,
) -> Result<Value, String> {
    let pub_sess = save_x_cookie_session(&state.config, &auth_token, &ct0, raw_cookie.as_deref())?;
    Ok(json!({ "success": true, "session": pub_sess }))
}

#[tauri::command]
pub fn x_auth_logout(state: State<'_, AppState>) -> Value {
    logout_x_session(&state.config);
    json!({ "success": true })
}

#[tauri::command]
pub fn fb_auth_status(state: State<'_, AppState>) -> Value {
    let sess = load_fb_session(&state.config);
    serde_json::to_value(fb_session_public(&sess)).unwrap_or_else(|_| json!({ "active": false }))
}

#[tauri::command]
pub fn fb_auth_cookie(
    state: State<'_, AppState>,
    c_user: String,
    xs: String,
    raw_cookie: Option<String>,
) -> Result<Value, String> {
    let pub_sess = save_fb_cookie_session(&state.config, &c_user, &xs, raw_cookie.as_deref())?;
    Ok(json!({ "success": true, "session": pub_sess }))
}

#[tauri::command]
pub fn fb_auth_logout(state: State<'_, AppState>) -> Value {
    logout_fb_session(&state.config);
    json!({ "success": true })
}

#[tauri::command]
pub fn ig_auth_status(state: State<'_, AppState>) -> Value {
    let sess = load_ig_session(&state.config);
    serde_json::to_value(sess).unwrap_or_else(|_| json!({ "active": false }))
}

#[tauri::command]
pub fn ig_auth_cookie(
    state: State<'_, AppState>,
    session_id: String,
    username: Option<String>,
) -> Result<Value, String> {
    let sess = save_cookie_session_value(&state.config, &session_id, username.as_deref())?;
    Ok(json!({ "success": true, "user": sess }))
}

#[tauri::command]
pub fn ig_auth_logout(state: State<'_, AppState>) -> Value {
    logout_ig_session(&state.config);
    json!({ "success": true })
}

#[tauri::command]
pub async fn get_instagram_highlight_items_cmd(
    state: State<'_, AppState>,
    highlight_id: String,
) -> Result<Value, String> {
    let sess = load_ig_session(&state.config);
    get_highlight_items(&state.http, &highlight_id, sess.session_id.as_deref()).await
}

#[tauri::command]
pub fn submit_suggestion(
    state: State<'_, AppState>,
    name: String,
    contact: String,
    message: String,
) -> Result<Value, String> {
    let msg = message.trim();
    if msg.is_empty() {
        return Err("La recomendación no puede estar vacía.".to_string());
    }
    let mut list: Vec<SuggestionItem> = if state.config.suggestions_file.exists() {
        fs::read_to_string(&state.config.suggestions_file)
            .ok()
            .and_then(|r| serde_json::from_str(&r).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    list.insert(
        0,
        SuggestionItem {
            id: format!("sug_{}", Utc::now().timestamp_millis()),
            timestamp: Utc::now().to_rfc3339(),
            name: if name.trim().is_empty() { "Anónimo".into() } else { name.trim().chars().take(100).collect() },
            contact: contact.trim().chars().take(150).collect(),
            message: msg.chars().take(2000).collect(),
        },
    );
    if let Some(p) = state.config.suggestions_file.parent() {
        let _ = fs::create_dir_all(p);
    }
    let _ = fs::write(
        &state.config.suggestions_file,
        serde_json::to_string_pretty(&list).unwrap_or_default(),
    );
    Ok(json!({ "success": true, "message": "¡Sugerencia enviada con éxito!" }))
}

#[tauri::command]
pub fn get_suggestions(state: State<'_, AppState>, admin_key: String) -> Result<Value, String> {
    let expected = state
        .config
        .get_admin_key()
        .ok_or_else(|| "Buzón no configurado en producción.".to_string())?;
    let valid: bool = admin_key.as_bytes().ct_eq(expected.as_bytes()).into();
    if !valid {
        return Err("Clave de administrador incorrecta.".to_string());
    }
    let list: Vec<SuggestionItem> = if state.config.suggestions_file.exists() {
        fs::read_to_string(&state.config.suggestions_file)
            .ok()
            .and_then(|r| serde_json::from_str(&r).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    Ok(json!({ "success": true, "count": list.len(), "suggestions": list }))
}

#[allow(clippy::too_many_arguments)]
fn finish_job(
    dm: Arc<DownloadManager>,
    job_id: &str,
    title: String,
    artist: Option<String>,
    item_type: &str,
    quality: String,
    format: String,
    cover: Option<String>,
    res: Result<PathBuf, String>,
    success_msg: &str,
) {
    dm.finish_cancel_handle(job_id);
    match res {
        Ok(path) => {
            let allow_zip = item_type == "instagram_carousel_all";
            if let Err(sec_err) = verify_safe_media_file(&path, allow_zip, true) {
                dm.update_job(job_id, |j| {
                    j.status = "error".to_string();
                    j.error = Some(sec_err);
                    j.message = Some("Bloqueado por escudo anti-malware".to_string());
                });
                return;
            }
            dm.update_job(job_id, |j| {
                j.status = "completed".to_string();
                j.percent = 100.0;
                j.file_path = Some(path.to_string_lossy().to_string());
                j.message = Some(success_msg.to_string());
            });
            dm.add_to_history(DownloadManager::build_history_item(
                title,
                artist,
                item_type,
                Some(quality),
                Some(format),
                path,
                cover,
            ));
        }
        Err(err) => {
            dm.update_job(job_id, |j| {
                if j.status != "cancelled" {
                    j.status = "error".to_string();
                    j.error = Some(err);
                    j.message = Some("Error en la descarga".to_string());
                }
            });
        }
    }
}
