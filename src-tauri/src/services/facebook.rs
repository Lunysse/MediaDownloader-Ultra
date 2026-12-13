use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Instant;

use chrono::Utc;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::sync::watch;
use tokio::time::Duration;

use crate::config::{AppConfigState, BinaryPaths};
use crate::download_manager::DownloadManager;
use crate::models::{FacebookMediaItem, FacebookSession, FacebookSessionPublic, QualityOption};
use crate::security::{validate_url, verify_safe_media_bytes};
use crate::services::ytdlp::{
    configure_hidden_command, extract_heights, inspect_ytdlp_json, kill_child_tree,
    move_file_to_dir, remove_dir_with_retry, run_ytdlp_download, TempStagingDir, YtDlpDownloadOpts,
};
use crate::utils::{build_quality_tiers, decode_html_entities, format_duration, sanitize_filename};

const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/// Archivo temporal Netscape cookies.txt que se elimina automáticamente al salir de ámbito.
pub struct TempCookieFile {
    pub path: PathBuf,
}

impl Drop for TempCookieFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

pub fn load_fb_session(config: &AppConfigState) -> FacebookSession {
    if config.fb_session_file.exists() {
        if let Ok(raw) = fs::read_to_string(&config.fb_session_file) {
            if let Ok(sess) = serde_json::from_str::<FacebookSession>(&raw) {
                if sess.active
                    && sess.c_user.as_deref().map(|s| !s.is_empty()).unwrap_or(false)
                    && sess.xs.as_deref().map(|s| !s.is_empty()).unwrap_or(false)
                {
                    return sess;
                }
            }
        }
    }
    FacebookSession::default()
}

pub fn fb_session_public(sess: &FacebookSession) -> FacebookSessionPublic {
    FacebookSessionPublic {
        active: sess.active,
        c_user: sess.c_user.clone(),
        user_label: sess.user_label.clone(),
        has_extra_cookies: sess.datr.is_some() || sess.sb.is_some(),
    }
}

fn clean_cookie_val(raw: &str, key_prefix: &str) -> String {
    let mut s = raw.trim().trim_matches('"').trim_matches('\'').to_string();
    let lower = s.to_lowercase();
    let prefix = format!("{key_prefix}=");
    if lower.starts_with(&prefix) {
        s = s[prefix.len()..].to_string();
    }
    s.trim().trim_end_matches(';').trim().to_string()
}

fn extract_cookie_map(raw: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for part in raw.split(';') {
        let trimmed = part.trim();
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim().to_lowercase();
            let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
            if !key.is_empty() && !val.is_empty() {
                map.insert(key, val);
            }
        }
    }
    map
}

fn has_control_chars(s: &str) -> bool {
    s.chars().any(|c| c.is_control() || c == '\r' || c == '\n')
}

pub fn save_fb_cookie_session(
    config: &AppConfigState,
    c_user_input: &str,
    xs_input: &str,
    raw_cookie_input: Option<&str>,
) -> Result<FacebookSessionPublic, String> {
    let mut map = HashMap::new();
    if let Some(raw) = raw_cookie_input {
        map.extend(extract_cookie_map(raw));
    }
    if c_user_input.contains(';') || c_user_input.to_lowercase().contains("xs=") {
        map.extend(extract_cookie_map(c_user_input));
    }
    if xs_input.contains(';') || xs_input.to_lowercase().contains("c_user=") {
        map.extend(extract_cookie_map(xs_input));
    }

    let c_user = map
        .get("c_user")
        .cloned()
        .unwrap_or_else(|| clean_cookie_val(c_user_input, "c_user"));
    let xs = map
        .get("xs")
        .cloned()
        .unwrap_or_else(|| clean_cookie_val(xs_input, "xs"));
    let datr = map.get("datr").cloned().filter(|v| !has_control_chars(v));
    let sb = map.get("sb").cloned().filter(|v| !has_control_chars(v));

    if c_user.is_empty() || !c_user.chars().all(|c| c.is_ascii_digit()) || c_user.len() < 4 || c_user.len() > 30 {
        return Err(
            "La cookie 'c_user' debe ser tu ID numérico de Facebook (ej. 100012345678901)."
                .to_string(),
        );
    }
    if xs.len() < 10 || has_control_chars(&xs) {
        return Err(
            "La cookie 'xs' no es válida. Cópiala completa desde DevTools > Application > Cookies > facebook.com."
                .to_string(),
        );
    }

    let sess = FacebookSession {
        active: true,
        c_user: Some(c_user.clone()),
        xs: Some(xs),
        datr,
        sb,
        user_label: Some(format!("ID {c_user}")),
    };

    if let Some(parent) = config.fb_session_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let body = serde_json::to_string_pretty(&sess).map_err(|e| e.to_string())?;
    fs::write(&config.fb_session_file, body)
        .map_err(|e| format!("No se pudo guardar la sesión de Facebook: {e}"))?;

    Ok(fb_session_public(&sess))
}

pub fn logout_fb_session(config: &AppConfigState) {
    if config.fb_session_file.exists() {
        let _ = fs::remove_file(&config.fb_session_file);
    }
}

pub fn build_fb_cookie_header(sess: &FacebookSession) -> Option<String> {
    let c_user = sess.c_user.as_deref()?;
    let xs = sess.xs.as_deref()?;
    if !sess.active || c_user.is_empty() || xs.is_empty() {
        return None;
    }
    let mut parts = vec![format!("c_user={c_user}"), format!("xs={xs}")];
    if let Some(ref datr) = sess.datr {
        if !datr.is_empty() {
            parts.push(format!("datr={datr}"));
        }
    }
    if let Some(ref sb) = sess.sb {
        if !sb.is_empty() {
            parts.push(format!("sb={sb}"));
        }
    }
    Some(parts.join("; "))
}

pub fn create_fb_netscape_cookies(temp_dir: &Path, sess: &FacebookSession) -> Option<TempCookieFile> {
    let c_user = sess.c_user.as_deref()?;
    let xs = sess.xs.as_deref()?;
    if !sess.active || c_user.is_empty() || xs.is_empty() {
        return None;
    }
    let _ = fs::create_dir_all(temp_dir);
    let path = temp_dir.join(format!("fb_cookies_{}.txt", Utc::now().timestamp_nanos_opt().unwrap_or(0)));
    let mut lines = vec![
        "# Netscape HTTP Cookie File".to_string(),
        format!(".facebook.com\tTRUE\t/\tTRUE\t2147483647\tc_user\t{c_user}"),
        format!(".facebook.com\tTRUE\t/\tTRUE\t2147483647\txs\t{xs}"),
    ];
    if let Some(ref datr) = sess.datr {
        if !datr.is_empty() {
            lines.push(format!(".facebook.com\tTRUE\t/\tTRUE\t2147483647\tdatr\t{datr}"));
        }
    }
    if let Some(ref sb) = sess.sb {
        if !sb.is_empty() {
            lines.push(format!(".facebook.com\tTRUE\t/\tTRUE\t2147483647\tsb\t{sb}"));
        }
    }
    fs::write(&path, lines.join("\n")).ok()?;
    Some(TempCookieFile { path })
}

/// Si el usuario pegó una URL redirigida de login (`facebook.com/login/?next=...`), extrae el destino real.
pub fn normalize_facebook_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Ok(mut parsed) = url::Url::parse(trimmed) {
        let host = parsed.host_str().unwrap_or("").to_lowercase();
        let path = parsed.path().to_lowercase();
        if (host.ends_with("facebook.com") || host == "fb.com")
            && (path.starts_with("/login") || path == "/login.php")
        {
            if let Some((_, next_val)) = parsed.query_pairs().find(|(k, _)| k == "next") {
                let candidate = next_val.trim().to_string();
                if let Ok(next_parsed) = url::Url::parse(&candidate) {
                    let nh = next_parsed.host_str().unwrap_or("").to_lowercase();
                    if nh.ends_with("facebook.com") || nh == "fb.watch" || nh == "fb.com" {
                        return normalize_facebook_url(&candidate);
                    }
                }
            }
        }
        if matches!(host.as_str(), "m.facebook.com" | "mbasic.facebook.com" | "web.facebook.com") {
            let _ = parsed.set_host(Some("www.facebook.com"));
            return parsed.to_string();
        }
    }
    trimmed.to_string()
}

pub fn is_facebook_story_url(url_str: &str) -> bool {
    if let Ok(parsed) = url::Url::parse(url_str) {
        let path = parsed.path().to_lowercase();
        return path.contains("/stories/");
    }
    url_str.to_lowercase().contains("/stories/")
}

pub fn extract_story_card_id(url_str: &str) -> Option<String> {
    let parsed = url::Url::parse(url_str).ok()?;
    let segs: Vec<&str> = parsed
        .path_segments()?
        .filter(|s| !s.is_empty())
        .collect();
    if segs.len() >= 3 && segs[0].eq_ignore_ascii_case("stories") {
        let decoded = url::form_urlencoded::parse(format!("v={}", segs[2]).as_bytes())
            .next()
            .map(|(_, v)| v.into_owned())
            .unwrap_or_else(|| segs[2].to_string());
        if !decoded.is_empty() {
            return Some(decoded);
        }
    }
    None
}

/// Extrae todos los bloques `<script type="application/json"...>...</script>` sin regex costosas.
fn extract_json_script_blocks(html: &str) -> Vec<&str> {
    let mut blocks = Vec::new();
    let lower = html.to_lowercase();
    let mut cursor = 0usize;
    while let Some(rel_start) = lower[cursor..].find("<script") {
        let tag_start = cursor + rel_start;
        let Some(rel_tag_end) = html[tag_start..].find('>') else {
            break;
        };
        let open_end = tag_start + rel_tag_end + 1;
        let open_tag = &lower[tag_start..open_end];
        let Some(rel_close) = lower[open_end..].find("</script>") else {
            break;
        };
        let close_start = open_end + rel_close;
        if open_tag.contains("application/json") {
            let body = html[open_end..close_start].trim();
            if body.starts_with('{') || body.starts_with('[') {
                blocks.push(body);
            }
        }
        cursor = close_start + "</script>".len();
    }
    blocks
}

#[derive(Debug, Clone)]
struct ExtractedStory {
    id: String,
    media_type: String,
    hd_url: String,
    sd_url: Option<String>,
    thumbnail: String,
    owner: Option<String>,
    duration: f64,
    width: Option<u64>,
    height: Option<u64>,
}

fn clean_fb_media_url(raw: &str) -> Option<String> {
    let cleaned = decode_html_entities(raw)
        .replace("\\/", "/")
        .replace("\\u0026", "&")
        .replace("&amp;", "&");
    if cleaned.starts_with("https://") || cleaned.starts_with("http://") {
        validate_url(&cleaned, true).ok()
    } else {
        None
    }
}

fn extract_video_urls_from_media(media: &Value) -> (Option<String>, Option<String>) {
    let mut hd: Option<String> = None;
    let mut sd: Option<String> = None;

    // 1. Esquema moderno Facebook 2025/2026: videoDeliveryResponseFragment.videoDeliveryResponseResult.progressive_urls
    let prog_paths = [
        "/videoDeliveryResponseFragment/videoDeliveryResponseResult/progressive_urls",
        "/video_grid_renderer/video/videoDeliveryResponseFragment/videoDeliveryResponseResult/progressive_urls",
        "/videoDeliveryResponseResult/progressive_urls",
        "/progressive_urls",
    ];
    for p in prog_paths {
        if let Some(arr) = media.pointer(p).and_then(|v| v.as_array()) {
            for item in arr {
                let raw_url = item
                    .get("progressive_url")
                    .or_else(|| item.get("url"))
                    .and_then(|v| v.as_str());
                let Some(u) = raw_url.and_then(clean_fb_media_url) else {
                    continue;
                };
                let q = item
                    .pointer("/metadata/quality")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_uppercase();
                if q == "HD" {
                    if hd.is_none() {
                        hd = Some(u);
                    }
                } else if q == "SD" {
                    if sd.is_none() {
                        sd = Some(u);
                    }
                } else if hd.is_none() {
                    hd = Some(u);
                } else if sd.is_none() {
                    sd = Some(u);
                }
            }
        }
    }

    // 2. Esquema legacy / clásico: videoDeliveryLegacyFields y campos directos
    let hd_candidates = [
        media.pointer("/videoDeliveryLegacyFields/browser_native_hd_url"),
        media.get("browser_native_hd_url"),
        media.get("playable_url_quality_hd"),
        media.pointer("/videoDeliveryLegacyFields/playable_url_quality_hd"),
    ];
    for c in hd_candidates.into_iter().flatten() {
        if hd.is_none() {
            if let Some(u) = c.as_str().and_then(clean_fb_media_url) {
                hd = Some(u);
            }
        }
    }

    let sd_candidates = [
        media.pointer("/videoDeliveryLegacyFields/browser_native_sd_url"),
        media.get("browser_native_sd_url"),
        media.get("playable_url"),
        media.pointer("/videoDeliveryLegacyFields/playable_url"),
    ];
    for c in sd_candidates.into_iter().flatten() {
        if sd.is_none() {
            if let Some(u) = c.as_str().and_then(clean_fb_media_url) {
                sd = Some(u);
            }
        }
    }

    if hd.is_none() && sd.is_some() {
        hd = sd.clone();
    }
    (hd, sd)
}

fn extract_best_image_from_media(media: &Value) -> Option<(String, Option<u64>, Option<u64>)> {
    let candidates = [
        media.get("image"),
        media.get("photo_image"),
        media.get("full_image"),
        media.get("previewImage"),
        media.pointer("/preferred_thumbnail/image"),
        media.get("thumbnailImage"),
    ];
    let mut best: Option<(String, u64, Option<u64>, Option<u64>)> = None;
    for node in candidates.into_iter().flatten() {
        let Some(uri) = node.get("uri").and_then(|v| v.as_str()).and_then(clean_fb_media_url) else {
            continue;
        };
        let w = node.get("width").and_then(|v| v.as_u64());
        let h = node.get("height").and_then(|v| v.as_u64());
        let area = w.unwrap_or(0).saturating_mul(h.unwrap_or(0));
        let replace = match &best {
            None => true,
            Some((_, prev_area, _, _)) => area > *prev_area,
        };
        if replace {
            best = Some((uri, area, w, h));
        }
    }
    best.map(|(u, _, w, h)| (u, w, h))
}

fn try_extract_story_from_media_node(
    media: &Value,
    card_id: Option<&str>,
    owner_hint: Option<&str>,
) -> Option<ExtractedStory> {
    let typename = media
        .get("__typename")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let media_id = card_id
        .map(|s| s.to_string())
        .or_else(|| media.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()))
        .unwrap_or_default();

    let (hd_vid, sd_vid) = extract_video_urls_from_media(media);
    let img_info = extract_best_image_from_media(media);

    let duration = media
        .get("playable_duration_in_ms")
        .and_then(|v| v.as_f64())
        .map(|ms| ms / 1000.0)
        .or_else(|| media.get("length_in_second").and_then(|v| v.as_f64()))
        .unwrap_or(0.0);

    let owner = owner_hint.map(|s| s.to_string()).or_else(|| {
        media
            .pointer("/owner/name")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    });

    if let Some(hd_url) = hd_vid {
        let thumb = img_info
            .as_ref()
            .map(|(u, _, _)| u.clone())
            .unwrap_or_default();
        let w = media
            .get("original_width")
            .or_else(|| media.get("width"))
            .and_then(|v| v.as_u64())
            .or_else(|| img_info.as_ref().and_then(|(_, w, _)| *w));
        let h = media
            .get("original_height")
            .or_else(|| media.get("height"))
            .and_then(|v| v.as_u64())
            .or_else(|| img_info.as_ref().and_then(|(_, _, h)| *h));
        return Some(ExtractedStory {
            id: media_id,
            media_type: "video".to_string(),
            hd_url,
            sd_url: sd_vid,
            thumbnail: thumb,
            owner,
            duration,
            width: w,
            height: h,
        });
    }

    // Si es una historia de foto (Photo / Image)
    if typename.eq_ignore_ascii_case("Photo")
        || typename.eq_ignore_ascii_case("Image")
        || (typename.is_empty() && media.get("image").is_some())
    {
        if let Some((img_url, w, h)) = img_info {
            // Filtrar iconos o avatares diminutos
            if w.unwrap_or(500) >= 240 && h.unwrap_or(500) >= 240 {
                return Some(ExtractedStory {
                    id: media_id,
                    media_type: "image".to_string(),
                    hd_url: img_url.clone(),
                    sd_url: None,
                    thumbnail: img_url,
                    owner,
                    duration: 0.0,
                    width: w,
                    height: h,
                });
            }
        }
    }
    None
}

fn collect_stories_from_value(
    val: &Value,
    owner_hint: Option<&str>,
    out: &mut Vec<ExtractedStory>,
    depth: usize,
) {
    if depth > 40 {
        return;
    }
    match val {
        Value::Object(map) => {
            let local_owner = map
                .get("story_bucket_owner")
                .and_then(|o| o.get("name"))
                .and_then(|n| n.as_str())
                .or_else(|| {
                    map.get("owner")
                        .and_then(|o| o.get("name"))
                        .and_then(|n| n.as_str())
                })
                .or_else(|| {
                    map.get("actors")
                        .and_then(|a| a.as_array())
                        .and_then(|a| a.first())
                        .and_then(|o| o.get("name"))
                        .and_then(|n| n.as_str())
                })
                .or(owner_hint);

            // Caso principal: nodo de tarjeta de historia con `attachments: [{ media: { ... } }]`
            if let Some(attachments) = map.get("attachments").and_then(|v| v.as_array()) {
                let card_id = map.get("id").and_then(|v| v.as_str());
                for att in attachments {
                    if let Some(media) = att.get("media") {
                        if let Some(story) = try_extract_story_from_media_node(media, card_id, local_owner) {
                            out.push(story);
                        }
                    }
                }
            }

            // Caso directo: objeto que ya es un nodo Video/Photo con delivery fields
            if map.contains_key("videoDeliveryResponseFragment")
                || map.contains_key("videoDeliveryLegacyFields")
                || map.contains_key("browser_native_hd_url")
                || map.contains_key("playable_url_quality_hd")
            {
                if let Some(story) = try_extract_story_from_media_node(val, None, local_owner) {
                    out.push(story);
                }
            }

            for (k, child) in map {
                if k == "attachments" {
                    continue;
                }
                collect_stories_from_value(child, local_owner, out, depth + 1);
            }
        }
        Value::Array(arr) => {
            for item in arr {
                collect_stories_from_value(item, owner_hint, out, depth + 1);
            }
        }
        _ => {}
    }
}

fn parse_stories_from_html(html: &str, target_card_id: Option<&str>) -> Vec<ExtractedStory> {
    let mut found = Vec::new();
    for block in extract_json_script_blocks(html) {
        if !block.contains("story")
            && !block.contains("progressive_url")
            && !block.contains("browser_native_")
            && !block.contains("playable_url")
            && !block.contains("attachments")
        {
            continue;
        }
        if let Ok(parsed) = serde_json::from_str::<Value>(block) {
            collect_stories_from_value(&parsed, None, &mut found, 0);
        }
    }

    // Respaldo regex para URLs progresivas/HD si Facebook cambió el wrapper JSON
    if found.is_empty() {
        let patterns = [
            r#""progressive_url"\s*:\s*"(https?:\\?/\\?/[^"]+)""#,
            r#""browser_native_hd_url"\s*:\s*"(https?:\\?/\\?/[^"]+)""#,
            r#""playable_url_quality_hd"\s*:\s*"(https?:\\?/\\?/[^"]+)""#,
            r#""browser_native_sd_url"\s*:\s*"(https?:\\?/\\?/[^"]+)""#,
            r#""playable_url"\s*:\s*"(https?:\\?/\\?/[^"]+)""#,
        ];
        for pat in patterns {
            if let Ok(re) = Regex::new(pat) {
                for cap in re.captures_iter(html) {
                    if let Some(u) = clean_fb_media_url(&cap[1]) {
                        found.push(ExtractedStory {
                            id: String::new(),
                            media_type: "video".to_string(),
                            hd_url: u,
                            sd_url: None,
                            thumbnail: String::new(),
                            owner: None,
                            duration: 0.0,
                            width: None,
                            height: None,
                        });
                    }
                }
            }
        }
    }

    // Deduplicar por URL principal (priorizando items con más metadatos)
    let mut seen_urls = HashSet::new();
    let mut deduped = Vec::new();
    for item in found {
        let key = item
            .hd_url
            .split('?')
            .next()
            .unwrap_or(&item.hd_url)
            .to_string();
        if seen_urls.insert(key) {
            deduped.push(item);
        }
    }

    // Si la URL apuntaba a una tarjeta específica de la historia, ponerla primero
    if let Some(target_id) = target_card_id {
        if let Some(pos) = deduped
            .iter()
            .position(|s| !s.id.is_empty() && (s.id == target_id || target_id.contains(&s.id)))
        {
            if pos > 0 {
                let target = deduped.remove(pos);
                deduped.insert(0, target);
            }
        }
    }

    deduped
}

async fn fetch_facebook_story_authenticated(
    client: &Client,
    url: &str,
    sess: &FacebookSession,
) -> Result<Value, String> {
    let Some(cookie_hdr) = build_fb_cookie_header(sess) else {
        return Err(
            "Las Historias de Facebook requieren iniciar sesión. Conecta tus cookies (c_user y xs) en el botón 'Sesión Facebook' arriba y vuelve a analizar."
                .to_string(),
        );
    };

    let resp = client
        .get(url)
        .header("User-Agent", DESKTOP_UA)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        )
        .header("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
        .header("Sec-Fetch-Dest", "document")
        .header("Sec-Fetch-Mode", "navigate")
        .header("Sec-Fetch-Site", "none")
        .header("Sec-Fetch-User", "?1")
        .header("Upgrade-Insecure-Requests", "1")
        .header("Cookie", cookie_hdr)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("Error conectando con Facebook: {e}"))?;

    let final_url = resp.url().to_string();
    let final_low = final_url.to_lowercase();
    if final_low.contains("/login") || final_low.contains("/checkpoint") {
        return Err(
            "Tu sesión de Facebook expiró o Facebook solicitó verificación. Actualiza tus cookies c_user y xs en 'Sesión Facebook'."
                .to_string(),
        );
    }

    let html = resp
        .text()
        .await
        .map_err(|e| format!("Error leyendo respuesta de Facebook: {e}"))?;

    let target_card_id = extract_story_card_id(url);
    let stories = parse_stories_from_html(&html, target_card_id.as_deref());

    if stories.is_empty() {
        let html_low = html.to_lowercase();
        if html_low.contains("name=\"email\"") && html_low.contains("name=\"pass\"") {
            return Err(
                "Tu sesión de Facebook expiró o es inválida. Vuelve a copiar c_user y xs en 'Sesión Facebook'."
                    .to_string(),
            );
        }
        return Err(
            "No se encontró contenido multimedia en esta Historia de Facebook (puede haber expirado después de 24h o ser solo para amigos)."
                .to_string(),
        );
    }

    let first = &stories[0];
    let owner = first
        .owner
        .clone()
        .or_else(|| stories.iter().find_map(|s| s.owner.clone()))
        .unwrap_or_else(|| "Historia de Facebook".to_string());

    let mut qualities = Vec::new();
    let mut quality_urls: HashMap<String, String> = HashMap::new();
    if first.media_type == "video" {
        qualities.push(QualityOption {
            value: "best".to_string(),
            label: "Máxima Calidad HD (Original)".to_string(),
            height: first.height.map(|h| h as u32),
            desc: None,
            badge: Some("HD".to_string()),
            is_native: Some(true),
        });
        quality_urls.insert("best".to_string(), first.hd_url.clone());
        if let Some(ref sd) = first.sd_url {
            if sd != &first.hd_url {
                qualities.push(QualityOption {
                    value: "sd".to_string(),
                    label: "Calidad Estándar (SD)".to_string(),
                    height: Some(480),
                    desc: None,
                    badge: Some("SD".to_string()),
                    is_native: Some(true),
                });
                quality_urls.insert("sd".to_string(), sd.clone());
            }
        }
    } else {
        qualities.push(QualityOption {
            value: "best".to_string(),
            label: "Imagen Original HD".to_string(),
            height: first.height.map(|h| h as u32),
            desc: None,
            badge: Some("FOTO".to_string()),
            is_native: Some(true),
        });
        quality_urls.insert("best".to_string(), first.hd_url.clone());
    }

    let story_items: Vec<FacebookMediaItem> = stories
        .iter()
        .enumerate()
        .map(|(idx, s)| {
            let mut item_q = HashMap::new();
            item_q.insert("best".to_string(), s.hd_url.clone());
            if let Some(ref sd) = s.sd_url {
                item_q.insert("sd".to_string(), sd.clone());
            }
            FacebookMediaItem {
                id: if s.id.is_empty() {
                    format!("story_{}", idx + 1)
                } else {
                    s.id.clone()
                },
                index: idx + 1,
                media_type: s.media_type.clone(),
                url: s.hd_url.clone(),
                sd_url: s.sd_url.clone(),
                thumbnail: if s.thumbnail.is_empty() {
                    None
                } else {
                    Some(s.thumbnail.clone())
                },
                title: Some(format!(
                    "{} — Historia #{}",
                    s.owner.as_deref().unwrap_or(&owner),
                    idx + 1
                )),
                duration_formatted: if s.media_type == "video" {
                    if s.duration > 0.0 {
                        Some(format_duration(s.duration))
                    } else {
                        Some("Video Historia".to_string())
                    }
                } else {
                    Some("Foto HD".to_string())
                },
                width: s.width,
                height: s.height,
            }
        })
        .collect();

    Ok(json!({
        "platform": "facebook",
        "type": "story",
        "mediaType": first.media_type,
        "id": first.id,
        "title": format!("Historia de {owner}"),
        "uploader": owner,
        "thumbnail": first.thumbnail,
        "duration": first.duration,
        "durationFormatted": if first.media_type == "video" {
            if first.duration > 0.0 { format_duration(first.duration) } else { "Historia Video HD".to_string() }
        } else {
            "Historia Foto HD".to_string()
        },
        "url": url,
        "directMediaUrl": first.hd_url,
        "qualityUrls": quality_urls,
        "qualities": qualities,
        "stories": story_items
    }))
}

async fn fetch_facebook_fast(client: &Client, url: &str) -> Option<Value> {
    if is_facebook_story_url(url) {
        return None;
    }
    let resp = client
        .get(url)
        .header(
            "User-Agent",
            "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
        )
        .timeout(Duration::from_secs(4))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    if resp.url().path().to_lowercase().contains("/login") {
        return None;
    }
    let html = resp.text().await.ok()?;
    let og_title_re =
        Regex::new(r#"(?i)<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']"#).ok()?;
    let og_img_re =
        Regex::new(r#"(?i)<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']"#).ok()?;
    let og_vid_re = Regex::new(
        r#"(?i)<meta[^>]+property=["']og:(?:video|type)["'][^>]+content=["']([^"']+)["']"#,
    )
    .ok()?;

    let title = decode_html_entities(&og_title_re.captures(&html)?[1]);
    let title_low = title.to_lowercase();
    if title.is_empty()
        || title_low == "facebook"
        || title_low.contains("inicia sesión")
        || title_low.contains("log in")
    {
        return None;
    }
    let has_vid_meta = og_vid_re
        .captures(&html)
        .map(|c| c[1].to_lowercase().contains("video"))
        .unwrap_or(false)
        || url.contains("/reel/")
        || url.contains("/videos/")
        || url.contains("/watch")
        || url.contains("fb.watch");
    if !has_vid_meta {
        return None;
    }

    let thumb = og_img_re
        .captures(&html)
        .map(|c| decode_html_entities(&c[1]).replace("&amp;", "&"))
        .unwrap_or_default();
    let (qualities, _) = build_quality_tiers(&[], 1080);

    Some(json!({
        "platform": "facebook",
        "type": "video",
        "mediaType": "video",
        "id": "",
        "title": title.chars().take(180).collect::<String>(),
        "uploader": "Facebook",
        "thumbnail": thumb,
        "duration": 0,
        "durationFormatted": "Video HD",
        "url": url,
        "qualities": qualities
    }))
}

fn friendly_facebook_error(raw_err: &str, has_session: bool) -> String {
    let low = raw_err.to_lowercase();
    if low.contains("/stories/") {
        if has_session {
            return "No se pudo extraer esta Historia de Facebook. Actualiza tus cookies c_user y xs en 'Sesión Facebook' o verifica que la historia siga activa.".to_string();
        }
        return "Las Historias de Facebook requieren sesión activa. Conecta tus cookies (c_user y xs) en 'Sesión Facebook' arriba y vuelve a intentarlo.".to_string();
    }
    if low.contains("facebook.com/login")
        || low.contains("login.php")
        || low.contains("registered users")
        || low.contains("only available to")
        || low.contains("cannot parse data")
        || low.contains("unsupported url")
    {
        if has_session {
            return "Facebook bloqueó el acceso a este enlace o tu sesión expiró. Actualiza tus cookies c_user y xs en 'Sesión Facebook' o revisa si el enlace contiene video.".to_string();
        }
        return "Este enlace de Facebook es privado, es una Historia o requiere iniciar sesión. Conecta tus cookies (c_user y xs) en 'Sesión Facebook' arriba y vuelve a analizar.".to_string();
    }
    raw_err.to_string()
}

pub async fn get_facebook_info(
    client: &Client,
    bins: &BinaryPaths,
    config: &AppConfigState,
    raw_url: &str,
) -> Result<Value, String> {
    let url = normalize_facebook_url(raw_url);
    let sess = load_fb_session(config);

    // 1. Historias de Facebook -> extractor autenticado dedicado (videos y fotos)
    if is_facebook_story_url(&url) {
        return fetch_facebook_story_authenticated(client, &url, &sess).await;
    }

    // 2. Ruta rápida pública para Reels/Videos/Watch sin arrancar yt-dlp
    if let Some(fast) = fetch_facebook_fast(client, &url).await {
        return Ok(fast);
    }

    // 3. Respaldo potente vía yt-dlp (inyectando cookies locales si el usuario conectó su cuenta)
    let _cookie_guard = create_fb_netscape_cookies(&config.temp_dir, &sess);
    let cookie_path_str = _cookie_guard
        .as_ref()
        .map(|c| c.path.to_string_lossy().to_string());
    let extra_args: Vec<&str> = match cookie_path_str.as_deref() {
        Some(p) => vec!["--cookies", p],
        None => vec![],
    };

    let info = inspect_ytdlp_json(bins, &url, &extra_args, 35)
        .await
        .map_err(|e| friendly_facebook_error(&e, sess.active))?;

    let heights = extract_heights(&info);
    let (qualities, _) = build_quality_tiers(&heights, 1080);

    let duration = info.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let raw_title = info
        .get("description")
        .or_else(|| info.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or("Video de Facebook");

    Ok(json!({
        "platform": "facebook",
        "type": "video",
        "mediaType": "video",
        "id": info.get("id").and_then(|v| v.as_str()).unwrap_or(""),
        "title": raw_title.chars().take(180).collect::<String>(),
        "uploader": info.get("uploader").or_else(|| info.get("channel")).and_then(|v| v.as_str()).unwrap_or("Facebook User"),
        "thumbnail": info.get("thumbnail").and_then(|v| v.as_str()).unwrap_or(""),
        "duration": duration,
        "durationFormatted": format_duration(duration),
        "url": info.get("webpage_url").and_then(|v| v.as_str()).unwrap_or(&url),
        "qualities": qualities
    }))
}

pub struct FacebookDownloadOpts {
    pub url: String,
    pub direct_media_url: Option<String>,
    pub media_type: Option<String>,
    pub mode: String,
    pub quality: String,
    pub audio_format: String,
    pub title: String,
    pub output_dir: PathBuf,
    pub temp_dir: PathBuf,
    pub session: FacebookSession,
}

async fn download_direct_fb_media(
    client: &Client,
    bins: &BinaryPaths,
    direct_url: &str,
    opts: &FacebookDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let _ = fs::create_dir_all(&opts.output_dir);
    let is_image = opts.media_type.as_deref() == Some("image") && opts.mode != "audio";

    dm.update_job(job_id, |j| {
        j.status = "downloading".to_string();
        j.percent = 5.0;
        j.message = Some("Descargando Historia de Facebook en calidad original...".to_string());
    });

    let mut req = client
        .get(direct_url)
        .header("User-Agent", DESKTOP_UA)
        .header("Referer", "https://www.facebook.com/");
    if let Some(cookie_hdr) = build_fb_cookie_header(&opts.session) {
        req = req.header("Cookie", cookie_hdr);
    }

    let mut resp = req
        .timeout(Duration::from_secs(90))
        .send()
        .await
        .map_err(|e| format!("Error descargando media de Facebook: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Facebook rechazó la descarga directa (HTTP {}). Vuelve a analizar el enlace.",
            resp.status().as_u16()
        ));
    }

    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    let total_bytes = resp.content_length().unwrap_or(0);

    let safe_base = sanitize_filename(&opts.title, "Facebook_Historia", 90);
    let ts = Utc::now().timestamp_millis();

    if is_image || content_type.starts_with("image/") {
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Error leyendo imagen de Historia: {e}"))?;
        verify_safe_media_bytes(&bytes, true)?;
        let ext = if content_type.contains("png") {
            "png"
        } else if content_type.contains("webp") {
            "webp"
        } else {
            "jpg"
        };
        let dest = opts.output_dir.join(format!("{safe_base}_{ts}.{ext}"));
        fs::write(&dest, &bytes).map_err(|e| format!("Error guardando foto de Historia: {e}"))?;
        return Ok(dest);
    }

    // Video directo (o temporal si se extrae audio)
    let want_audio = opts.mode == "audio";
    let staging = TempStagingDir::new(&opts.temp_dir, job_id);
    let video_dest = staging.path.join(format!("{safe_base}_{ts}.mp4"));

    let mut file = tokio::fs::File::create(&video_dest)
        .await
        .map_err(|e| format!("Error creando archivo de salida: {e}"))?;
    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut downloaded: u64 = 0;

    loop {
        tokio::select! {
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    drop(file);
                    remove_dir_with_retry(&staging.path).await;
                    return Err("Descarga cancelada por el usuario.".to_string());
                }
            }
            chunk_res = resp.chunk() => {
                match chunk_res {
                    Ok(Some(chunk)) => {
                        file.write_all(&chunk).await.map_err(|e| format!("Error escribiendo archivo: {e}"))?;
                        downloaded += chunk.len() as u64;
                        if last_emit.elapsed().as_millis() >= 110 {
                            last_emit = Instant::now();
                            let elapsed = started.elapsed().as_secs_f64().max(0.05);
                            let bps = (downloaded as f64) / elapsed;
                            let speed = if bps >= 1024.0 * 1024.0 {
                                format!("{:.2} MB/s", bps / (1024.0 * 1024.0))
                            } else {
                                format!("{:.0} KB/s", bps / 1024.0)
                            };
                            let max_pct = if want_audio { 80.0 } else { 96.0 };
                            let (pct, eta) = if total_bytes > 0 {
                                let ratio = (downloaded as f64 / total_bytes as f64).min(1.0);
                                let rem = total_bytes.saturating_sub(downloaded) as f64 / bps.max(1.0);
                                (
                                    (ratio * max_pct).max(3.0),
                                    format!("{:02}:{:02}", (rem as u64) / 60, (rem as u64) % 60),
                                )
                            } else {
                                (50.0, "--:--".to_string())
                            };
                            dm.update_job(job_id, |j| {
                                j.status = "downloading".to_string();
                                j.percent = pct;
                                j.speed = speed.clone();
                                j.eta = eta;
                                j.message = Some(format!("Descargando Historia... {pct:.1}% ({speed})"));
                            });
                        }
                    }
                    Err(e) => {
                        drop(file);
                        remove_dir_with_retry(&staging.path).await;
                        return Err(format!("Error en el stream de Facebook: {e}"));
                    }
                    Ok(None) => break,
                }
            }
        }
    }
    file.flush().await.ok();
    drop(file);

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    if !want_audio {
        let final_video = move_file_to_dir(&video_dest, &opts.output_dir)?;
        remove_dir_with_retry(&staging.path).await;
        return Ok(final_video);
    }

    // Extraer audio con FFmpeg
    dm.update_job(job_id, |j| {
        j.status = "processing".to_string();
        j.percent = 88.0;
        j.message = Some(format!("Extrayendo audio {} con FFmpeg...", opts.audio_format.to_uppercase()));
    });

    let audio_dest = staging
        .path
        .join(format!("{safe_base}_{ts}.{}", opts.audio_format));
    let mut ff = Command::new(&bins.ffmpeg_cmd);
    configure_hidden_command(&mut ff);
    ff.args(["-y", "-i"])
        .arg(&video_dest)
        .args(["-vn"]);
    match opts.audio_format.as_str() {
        "mp3" => {
            ff.args(["-c:a", "libmp3lame", "-b:a", "320k"]);
        }
        "m4a" => {
            ff.args(["-c:a", "aac", "-b:a", "256k"]);
        }
        "flac" => {
            ff.args(["-c:a", "flac"]);
        }
        "wav" => {
            ff.args(["-c:a", "pcm_s16le"]);
        }
        _ => {
            ff.args(["-c:a", "libmp3lame", "-b:a", "320k"]);
        }
    }
    ff.arg(&audio_dest)
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    let mut child = ff
        .spawn()
        .map_err(|e| format!("Error iniciando FFmpeg para audio: {e}"))?;

    tokio::select! {
        _ = cancel_rx.changed() => {
            if *cancel_rx.borrow() {
                kill_child_tree(&mut child).await;
                remove_dir_with_retry(&staging.path).await;
                return Err("Descarga cancelada por el usuario.".to_string());
            }
        }
        st = child.wait() => {
            let status = st.map_err(|e| format!("Error esperando FFmpeg: {e}"))?;
            if !status.success() {
                remove_dir_with_retry(&staging.path).await;
                return Err("FFmpeg no pudo extraer el audio de la Historia (puede no tener pista de sonido).".to_string());
            }
        }
    }

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    let final_audio = move_file_to_dir(&audio_dest, &opts.output_dir)?;
    remove_dir_with_retry(&staging.path).await;
    Ok(final_audio)
}

pub async fn download_facebook_media(
    client: &Client,
    bins: &BinaryPaths,
    opts: FacebookDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    if let Some(ref direct) = opts.direct_media_url {
        if !direct.trim().is_empty() {
            return download_direct_fb_media(client, bins, direct, &opts, dm, job_id, cancel_rx)
                .await;
        }
    }

    let cookie_guard = create_fb_netscape_cookies(&opts.temp_dir, &opts.session);
    let cookies_path = cookie_guard.as_ref().map(|c| c.path.clone());
    let normalized = normalize_facebook_url(&opts.url);

    let res = run_ytdlp_download(
        bins,
        YtDlpDownloadOpts {
            url: normalized,
            mode: opts.mode,
            quality: opts.quality,
            audio_format: opts.audio_format,
            output_dir: opts.output_dir,
            embed_thumbnail: false,
            no_check_certs: false,
            cookies_file: cookies_path,
        },
        dm,
        job_id,
        cancel_rx,
    )
    .await;

    drop(cookie_guard);
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_facebook_login_redirect() {
        let redirected = "https://www.facebook.com/login.php?next=https%3A%2F%2Fwww.facebook.com%2Fstories%2F512345%2FUzpfSVNDOjEyMw%3D%3D%2F";
        let normalized = normalize_facebook_url(redirected);
        assert_eq!(
            normalized,
            "https://www.facebook.com/stories/512345/UzpfSVNDOjEyMw==/"
        );
        assert!(is_facebook_story_url(&normalized));
        assert_eq!(
            extract_story_card_id(&normalized),
            Some("UzpfSVNDOjEyMw==".to_string())
        );
    }

    #[test]
    fn test_parse_story_from_relay_json_video_and_photo() {
        let html = r#"
        <html><head></head><body>
        <script type="application/json" data-sjs>
        {
          "require": [[{
            "story_bucket_owner": { "name": "Nicole Test" },
            "attachments": [
              {
                "media": {
                  "__typename": "Video",
                  "id": "vid_123",
                  "playable_duration_in_ms": 14500,
                  "preferred_thumbnail": { "image": { "uri": "https://scontent.xx.fbcdn.net/thumb.jpg", "width": 720, "height": 1280 } },
                  "videoDeliveryResponseFragment": {
                    "videoDeliveryResponseResult": {
                      "progressive_urls": [
                        { "progressive_url": "https://video.xx.fbcdn.net/sd.mp4", "metadata": { "quality": "SD" } },
                        { "progressive_url": "https://video.xx.fbcdn.net/hd.mp4", "metadata": { "quality": "HD" } }
                      ]
                    }
                  }
                }
              },
              {
                "media": {
                  "__typename": "Photo",
                  "id": "photo_456",
                  "image": { "uri": "https://scontent.xx.fbcdn.net/story_photo.jpg", "width": 1080, "height": 1920 }
                }
              }
            ]
          }]]
        }
        </script>
        </body></html>
        "#;

        let stories = parse_stories_from_html(html, None);
        assert_eq!(stories.len(), 2);
        assert_eq!(stories[0].media_type, "video");
        assert_eq!(stories[0].hd_url, "https://video.xx.fbcdn.net/hd.mp4");
        assert_eq!(stories[0].sd_url.as_deref(), Some("https://video.xx.fbcdn.net/sd.mp4"));
        assert_eq!(stories[0].owner.as_deref(), Some("Nicole Test"));
        assert_eq!(stories[1].media_type, "image");
        assert_eq!(stories[1].hd_url, "https://scontent.xx.fbcdn.net/story_photo.jpg");
    }

    #[test]
    fn test_extract_cookie_map_parses_full_header() {
        let m = extract_cookie_map("datr=abc123; sb=xyz; c_user=100099887766; xs=42%3AhelloWorld123456;");
        assert_eq!(m.get("c_user").map(|s| s.as_str()), Some("100099887766"));
        assert_eq!(m.get("xs").map(|s| s.as_str()), Some("42%3AhelloWorld123456"));
        assert_eq!(m.get("datr").map(|s| s.as_str()), Some("abc123"));
    }
}
