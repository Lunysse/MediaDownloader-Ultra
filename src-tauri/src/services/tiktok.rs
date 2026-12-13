use std::path::PathBuf;
use std::sync::Arc;

use chrono::Utc;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::sync::watch;

use crate::config::BinaryPaths;
use crate::download_manager::DownloadManager;
use crate::services::ytdlp::{
    extract_heights, inspect_ytdlp_json, move_file_to_dir, remove_dir_with_retry,
    run_ytdlp_download, stream_direct_http_to_file, DirectStreamOpts, TempStagingDir,
    YtDlpDownloadOpts,
};
use crate::utils::{build_quality_tiers, decode_html_entities, format_duration, sanitize_filename};

const MAX_DIRECT_TIKTOK_BYTES: usize = 350 * 1024 * 1024;

/// Consulta metadatos de TikTok (soporta tiktok.com, vm.tiktok.com, vt.tiktok.com)
/// priorizando la API rápida tikwm.com (~0.5s, HD sin marca de agua) con respaldo vía yt-dlp (-4).
pub async fn get_tiktok_info(
    client: &Client,
    bins: &BinaryPaths,
    url: &str,
) -> Result<Value, String> {
    // 1. Ruta ultra-rápida vía tikwm.com (responde en ~0.4-0.8s sin arrancar yt-dlp)
    if let Ok(resp) = client
        .get("https://www.tikwm.com/api/")
        .query(&[("url", url), ("hd", "1")])
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .timeout(std::time::Duration::from_secs(7))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(payload) = resp.json::<Value>().await {
                if let Some(data) = payload.get("data") {
                    let direct_hd = data
                        .get("hdplay")
                        .or_else(|| data.get("play"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();

                    if !direct_hd.is_empty() {
                        let dur = data.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
                        let (qualities, max_h) = build_quality_tiers(&[1080, 720], 1080);

                        return Ok(json!({
                            "platform": "tiktok",
                            "id": data.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                            "title": data.get("title").and_then(|v| v.as_str()).unwrap_or("Video de TikTok").chars().take(180).collect::<String>(),
                            "uploader": data.pointer("/author/nickname").and_then(|v| v.as_str()).unwrap_or("TikTok User"),
                            "uploaderHandle": data.pointer("/author/unique_id").and_then(|v| v.as_str()).map(|s| format!("@{s}")).unwrap_or_default(),
                            "thumbnail": data.get("cover").and_then(|v| v.as_str()).unwrap_or(""),
                            "duration": dur,
                            "durationFormatted": format_duration(dur),
                            "viewCount": data.get("play_count").and_then(|v| v.as_u64()),
                            "likeCount": data.get("digg_count").and_then(|v| v.as_u64()),
                            "url": url,
                            "directMediaUrl": direct_hd,
                            "noWatermarkAvailable": true,
                            "qualities": qualities,
                            "maxHeight": max_h
                        }));
                    }
                }
            }
        }
    }

    // 2. Respaldo vía yt-dlp (-4 IPv4 forzado)
    let info = inspect_ytdlp_json(bins, url, &[], 30).await?;
    let heights = extract_heights(&info);
    let (qualities, max_h) = build_quality_tiers(&heights, 1080);
    let dur = info.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let raw_title = info
        .get("description")
        .or_else(|| info.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or("Video de TikTok");

    Ok(json!({
        "platform": "tiktok",
        "id": info.get("id").and_then(|v| v.as_str()).unwrap_or(""),
        "title": decode_html_entities(raw_title).chars().take(180).collect::<String>(),
        "uploader": decode_html_entities(
            info.get("creator")
                .or_else(|| info.get("uploader"))
                .and_then(|v| v.as_str())
                .unwrap_or("TikTok User")
        ),
        "uploaderHandle": info.get("uploader_id").and_then(|v| v.as_str()).map(|s| format!("@{s}")).unwrap_or_default(),
        "thumbnail": info.get("thumbnail").and_then(|v| v.as_str()).unwrap_or(""),
        "duration": dur,
        "durationFormatted": format_duration(dur),
        "viewCount": info.get("view_count").and_then(|v| v.as_u64()),
        "likeCount": info.get("like_count").and_then(|v| v.as_u64()),
        "url": info.get("webpage_url").and_then(|v| v.as_str()).unwrap_or(url),
        "noWatermarkAvailable": true,
        "qualities": qualities,
        "maxHeight": max_h
    }))
}

pub struct TikTokDownloadOpts {
    pub url: String,
    pub mode: String,
    pub quality: String,
    pub audio_format: String,
    pub title: String,
    pub direct_media_url: Option<String>,
    pub output_dir: PathBuf,
}

pub async fn download_tiktok(
    client: &Client,
    bins: &BinaryPaths,
    opts: TikTokDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let TikTokDownloadOpts {
        url,
        mode,
        quality,
        audio_format,
        title,
        direct_media_url,
        output_dir,
    } = opts;
    // Si viene direct_media_url de tikwm y el modo es video, streaming nativo en Rust con progreso en vivo y cancelación
    if mode == "video" {
        if let Some(direct) = direct_media_url.filter(|u| !u.is_empty()) {
            let staging = TempStagingDir::new(&dm.config.temp_dir, job_id);
            let clean = sanitize_filename(&title, "TikTok", 90);
            let staged_out = staging
                .path
                .join(format!("{clean}_{}.mp4", Utc::now().timestamp_millis()));
            match stream_direct_http_to_file(
                client,
                DirectStreamOpts {
                    url: &direct,
                    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    referer: Some("https://www.tiktok.com/"),
                    dest_path: &staged_out,
                    max_bytes: MAX_DIRECT_TIKTOK_BYTES,
                    allow_image: false,
                    label: "TikTok HD",
                    max_percent: 98.0,
                },
                &dm,
                job_id,
                &mut cancel_rx,
            )
            .await
            {
                Ok(_) => {
                    let final_path = move_file_to_dir(&staged_out, &output_dir)?;
                    remove_dir_with_retry(&staging.path).await;
                    return Ok(final_path);
                }
                Err(e) if e.contains("cancelada") || e.contains("seguridad") || e.contains("límite") => {
                    remove_dir_with_retry(&staging.path).await;
                    return Err(e);
                }
                Err(_) => {
                    remove_dir_with_retry(&staging.path).await;
                }
            }
        }
    }

    run_ytdlp_download(
        bins,
        YtDlpDownloadOpts {
            url,
            mode,
            quality,
            audio_format,
            output_dir,
            embed_thumbnail: false,
            no_check_certs: false,
            cookies_file: None,
        },
        dm,
        job_id,
        cancel_rx,
    )
    .await
}
