use chrono::Utc;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};

use crate::config::BinaryPaths;
use crate::security::validate_url;
use crate::services::ytdlp::{extract_heights, inspect_ytdlp_json};
use crate::utils::{build_quality_tiers, format_duration};

async fn scrape_html_for_media(client: &Client, page_url: &str) -> Option<(String, String, String)> {
    let resp = client
        .get(page_url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        )
        .timeout(std::time::Duration::from_secs(4))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let html = resp.text().await.ok()?;

    let title_re = Regex::new(r"(?i)<title[^>]*>([^<]+)</title>").ok()?;
    let title = title_re
        .captures(&html)
        .map(|c| c[1].trim().to_string())
        .unwrap_or_else(|| "Video Detectado en Página Web".to_string());

    let og_img_re = Regex::new(r#"(?i)<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']"#).ok()?;
    let thumb = og_img_re
        .captures(&html)
        .map(|c| c[1].to_string())
        .unwrap_or_default();

    let patterns = [
        r#"(?i)<meta[^>]+property=["']og:video(?::(?:url|secure_url))?["'][^>]+content=["']([^"']+)["']"#,
        r#"(?i)<(?:video|source)[^>]+src=["']([^"']+\.(?:mp4|m3u8|webm|mov|m4v)[^"']*)["']"#,
        r#"(?i)["'](https?://[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*)["']"#,
    ];

    for pat in patterns {
        if let Ok(re) = Regex::new(pat) {
            if let Some(caps) = re.captures(&html) {
                let raw_media = caps[1].replace("\\/", "/");
                let resolved = url::Url::parse(page_url)
                    .ok()
                    .and_then(|base| base.join(&raw_media).ok())
                    .map(|u| u.to_string())
                    .unwrap_or(raw_media);
                if let Ok(safe_media) = validate_url(&resolved, true) {
                    return Some((safe_media, title, thumb));
                }
            }
        }
    }
    None
}

pub async fn get_generic_web_info(client: &Client, bins: &BinaryPaths, url: &str) -> Result<Value, String> {
    let domain = url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .unwrap_or_else(|| "web".to_string());

    // 1. Escaneo HTML5 rápido en Rust nativo (~0.4s) para videos MP4/M3U8/og:video directos
    if let Some((media_url, title, thumb)) = scrape_html_for_media(client, url).await {
        let (qualities, max_h) = build_quality_tiers(&[], 1080);
        return Ok(json!({
            "platform": "generic",
            "id": format!("web_{}", Utc::now().timestamp_millis()),
            "title": title,
            "uploader": domain,
            "domain": domain,
            "thumbnail": thumb,
            "duration": 0,
            "durationFormatted": "Directo / Stream",
            "url": url,
            "directMediaUrl": media_url,
            "qualities": qualities,
            "maxHeight": max_h
        }));
    }

    // 2. Respaldo potente vía yt-dlp (-4 IPv4 forzado) para sitios complejos (Vimeo, Twitch, Reddit, etc.)
    if let Ok(info) = inspect_ytdlp_json(bins, url, &[], 25).await {
        let heights = extract_heights(&info);
        let (qualities, max_h) = build_quality_tiers(&heights, 1080);
        let dur = info.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);

        return Ok(json!({
            "platform": "generic",
            "id": info.get("id").and_then(|v| v.as_str()).unwrap_or("web"),
            "title": info.get("title").or_else(|| info.get("description")).and_then(|v| v.as_str()).unwrap_or("Video Web").chars().take(180).collect::<String>(),
            "uploader": info.get("uploader").or_else(|| info.get("creator")).and_then(|v| v.as_str()).unwrap_or(&domain),
            "domain": domain,
            "thumbnail": info.get("thumbnail").and_then(|v| v.as_str()).unwrap_or(""),
            "duration": dur,
            "durationFormatted": format_duration(dur),
            "url": info.get("webpage_url").and_then(|v| v.as_str()).unwrap_or(url),
            "directMediaUrl": info.get("url").and_then(|v| v.as_str()).unwrap_or(""),
            "qualities": qualities,
            "maxHeight": max_h
        }));
    }

    Err("No se pudo detectar video compatible en la página web.".to_string())
}
