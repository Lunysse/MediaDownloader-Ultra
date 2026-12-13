use std::collections::HashMap;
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

use crate::config::{AppConfigState, BinaryPaths};
use crate::download_manager::DownloadManager;
use crate::models::{TwitterSession, TwitterSessionPublic};
use crate::security::{validate_url, verify_safe_media_bytes};
use crate::services::gif::{convert_video_to_gif, GifOptions};
use crate::services::ytdlp::{
    configure_hidden_command, extract_heights, inspect_ytdlp_json, kill_child_tree,
    move_file_to_dir, remove_dir_with_retry, run_ytdlp_download, TempStagingDir, YtDlpDownloadOpts,
};
use crate::utils::{build_quality_tiers, format_duration, sanitize_filename};

const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
const MAX_GIF_FILE_BYTES: usize = 25 * 1024 * 1024;

/// Archivo temporal Netscape cookies.txt para X que se elimina automáticamente al salir de ámbito.
pub struct TempXCookieFile {
    pub path: PathBuf,
}

impl Drop for TempXCookieFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

pub fn load_x_session(config: &AppConfigState) -> TwitterSession {
    if config.x_session_file.exists() {
        if let Ok(raw) = fs::read_to_string(&config.x_session_file) {
            if let Ok(sess) = serde_json::from_str::<TwitterSession>(&raw) {
                if sess.active
                    && sess.auth_token.as_deref().map(|s| !s.is_empty()).unwrap_or(false)
                    && sess.ct0.as_deref().map(|s| !s.is_empty()).unwrap_or(false)
                {
                    return sess;
                }
            }
        }
    }
    TwitterSession::default()
}

pub fn x_session_public(sess: &TwitterSession) -> TwitterSessionPublic {
    TwitterSessionPublic {
        active: sess.active,
        user_label: sess.user_label.clone(),
    }
}

fn clean_x_cookie_val(raw: &str, key_prefix: &str) -> String {
    let mut s = raw.trim().trim_matches('"').trim_matches('\'').to_string();
    let lower = s.to_lowercase();
    let prefix = format!("{key_prefix}=");
    if lower.starts_with(&prefix) {
        s = s[prefix.len()..].to_string();
    }
    s.trim().trim_end_matches(';').trim().to_string()
}

fn extract_x_cookie_map(raw: &str) -> HashMap<String, String> {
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

fn has_ctrl(s: &str) -> bool {
    s.chars().any(|c| c.is_control() || c == '\r' || c == '\n')
}

pub fn save_x_cookie_session(
    config: &AppConfigState,
    auth_token_input: &str,
    ct0_input: &str,
    raw_cookie_input: Option<&str>,
) -> Result<TwitterSessionPublic, String> {
    let mut map = HashMap::new();
    if let Some(raw) = raw_cookie_input {
        map.extend(extract_x_cookie_map(raw));
    }
    if auth_token_input.contains(';') || auth_token_input.to_lowercase().contains("ct0=") {
        map.extend(extract_x_cookie_map(auth_token_input));
    }
    if ct0_input.contains(';') || ct0_input.to_lowercase().contains("auth_token=") {
        map.extend(extract_x_cookie_map(ct0_input));
    }

    let auth_token = map
        .get("auth_token")
        .cloned()
        .unwrap_or_else(|| clean_x_cookie_val(auth_token_input, "auth_token"));
    let ct0 = map
        .get("ct0")
        .cloned()
        .unwrap_or_else(|| clean_x_cookie_val(ct0_input, "ct0"));

    if auth_token.len() < 16 || has_ctrl(&auth_token) {
        return Err(
            "La cookie 'auth_token' de X no es válida. Cópiala completa desde DevTools > Application > Cookies > x.com."
                .to_string(),
        );
    }
    if ct0.len() < 16 || has_ctrl(&ct0) {
        return Err(
            "La cookie 'ct0' de X no es válida. Cópiala completa desde DevTools > Application > Cookies > x.com."
                .to_string(),
        );
    }

    let suffix: String = auth_token.chars().rev().take(4).collect::<String>().chars().rev().collect();
    let sess = TwitterSession {
        active: true,
        auth_token: Some(auth_token),
        ct0: Some(ct0),
        user_label: Some(format!("Cuenta X ••••{suffix}")),
    };

    if let Some(parent) = config.x_session_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let body = serde_json::to_string_pretty(&sess).map_err(|e| e.to_string())?;
    fs::write(&config.x_session_file, body)
        .map_err(|e| format!("No se pudo guardar la sesión de X: {e}"))?;

    Ok(x_session_public(&sess))
}

pub fn logout_x_session(config: &AppConfigState) {
    if config.x_session_file.exists() {
        let _ = fs::remove_file(&config.x_session_file);
    }
}

pub fn create_x_netscape_cookies(temp_dir: &Path, sess: &TwitterSession) -> Option<TempXCookieFile> {
    let auth_token = sess.auth_token.as_deref()?;
    let ct0 = sess.ct0.as_deref()?;
    if !sess.active || auth_token.is_empty() || ct0.is_empty() {
        return None;
    }
    let _ = fs::create_dir_all(temp_dir);
    let path = temp_dir.join(format!("x_cookies_{}.txt", Utc::now().timestamp_nanos_opt().unwrap_or(0)));
    let lines = [
        "# Netscape HTTP Cookie File".to_string(),
        format!(".x.com\tTRUE\t/\tTRUE\t2147483647\tauth_token\t{auth_token}"),
        format!(".x.com\tTRUE\t/\tTRUE\t2147483647\tct0\t{ct0}"),
        format!(".twitter.com\tTRUE\t/\tTRUE\t2147483647\tauth_token\t{auth_token}"),
        format!(".twitter.com\tTRUE\t/\tTRUE\t2147483647\tct0\t{ct0}"),
    ];
    fs::write(&path, lines.join("\n")).ok()?;
    Some(TempXCookieFile { path })
}

fn friendly_twitter_error(raw_err: Option<&str>, has_session: bool) -> String {
    if let Some(err) = raw_err {
        let low = err.to_lowercase();
        if low.contains("nsfw")
            || low.contains("age")
            || low.contains("sensitive")
            || low.contains("requires authentication")
            || low.contains("protected")
            || low.contains("login")
            || low.contains("401")
            || low.contains("403")
        {
            if has_session {
                return "X bloqueó esta publicación o tu sesión expiró. Actualiza tus cookies auth_token y ct0 en 'Sesión X' arriba y vuelve a intentarlo.".to_string();
            }
            return "Esta publicación de X está marcada como contenido delicado (+18) o protegida. Conecta tus cookies locales (auth_token y ct0) en 'Sesión X' arriba para analizarla.".to_string();
        }
    }
    "No se encontró video ni GIF disponible en esta publicación de X.".to_string()
}

fn extract_tweet_id(url: &str) -> Option<String> {
    let re = Regex::new(r"(?i)(?:status|statuses)/(\d+)").ok()?;
    re.captures(url).map(|c| c[1].to_string())
}

/// Extrae todas las URLs candidatas dentro del JSON de un tweet (facets expandidos, texto, external media, quote).
fn collect_tweet_urls(tweet: &Value) -> Vec<String> {
    let mut urls: Vec<String> = Vec::new();
    let mut push_unique = |raw: &str| {
        let trimmed = raw
            .trim()
            .trim_end_matches([')', ']', ',', '.', ';', '"', '\'']);
        if (trimmed.starts_with("https://") || trimmed.starts_with("http://"))
            && !urls.iter().any(|u| u == trimmed)
        {
            urls.push(trimmed.to_string());
        }
    };

    if let Some(facets) = tweet.pointer("/raw_text/facets").and_then(|v| v.as_array()) {
        for f in facets {
            if let Some(rep) = f.get("replacement").and_then(|v| v.as_str()) {
                push_unique(rep);
            }
            if let Some(orig) = f.get("original").and_then(|v| v.as_str()) {
                push_unique(orig);
            }
        }
    }

    if let Some(ext_url) = tweet.pointer("/media/external/url").and_then(|v| v.as_str()) {
        push_unique(ext_url);
    }

    let url_re = Regex::new(r#"https?://[^\s<>"']+"#).unwrap();
    if let Some(text) = tweet.get("text").and_then(|v| v.as_str()) {
        for m in url_re.find_iter(text) {
            push_unique(m.as_str());
        }
    }
    if let Some(q_text) = tweet.pointer("/quote/text").and_then(|v| v.as_str()) {
        for m in url_re.find_iter(q_text) {
            push_unique(m.as_str());
        }
    }

    urls
}

/// Convierte enlaces de Giphy a su enlace directo `.gif` listo para Discord.
pub fn normalize_direct_gif_url(raw: &str) -> Option<String> {
    let parsed = url::Url::parse(raw.trim()).ok()?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return None;
    }
    let host = parsed.host_str()?.to_lowercase();
    let path_low = parsed.path().to_lowercase();

    // 1. Cualquier URL directa que termine en .gif (Tenor CDN, Giphy CDN, Imgur, Catbox, etc.)
    if path_low.ends_with(".gif") {
        return Some(raw.trim().to_string());
    }

    // 2. Imgur .gifv -> .gif
    if (host == "i.imgur.com" || host == "imgur.com") && path_low.ends_with(".gifv") {
        return Some(format!("{}://{}{}", parsed.scheme(), host, &parsed.path()[..parsed.path().len() - 1]));
    }

    // 3. Giphy página -> https://media.giphy.com/media/{ID}/giphy.gif
    if host == "giphy.com" || host == "www.giphy.com" {
        let giphy_re = Regex::new(r"(?i)/(?:gifs|embed|media)/(?:[a-z0-9-]+-)?([a-zA-Z0-9]+)(?:/|$)").ok()?;
        if let Some(caps) = giphy_re.captures(parsed.path()) {
            let id = &caps[1];
            if id.len() >= 6 {
                return Some(format!("https://media.giphy.com/media/{id}/giphy.gif"));
            }
        }
    }

    None
}

fn is_tenor_page_url(raw: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw.trim()) else {
        return false;
    };
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.to_lowercase();
    (h == "tenor.com" || h == "www.tenor.com") && parsed.path().contains("/view/")
}

/// Extrae el enlace directo `media*.tenor.com/.../*.gif` desde una página `tenor.com/view/...`
/// para que al pegarlo en Discord se muestre como GIF sin pasar por X ni tarjetas extra.
async fn resolve_tenor_direct_gif(client: &Client, tenor_url: &str) -> Option<String> {
    let clean = validate_url(tenor_url, true).ok()?;
    let resp = client
        .get(&clean)
        .header("User-Agent", BROWSER_UA)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let html = resp.text().await.ok()?;

    // Priorizar media1.tenor.com / media.tenor.com .gif en og:image o contenido embebido
    let patterns = [
        r#"(?i)<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["'](https://media\d*\.tenor\.com/[^"']+\.gif(?:\?[^"']*)?)["']"#,
        r#"(?i)["'](https://media\d*\.tenor\.com/[^"'\s\\]+\.gif)["']"#,
        r#"(?i)["'](https://c\.tenor\.com/[^"'\s\\]+\.gif)["']"#,
    ];

    for pat in patterns {
        if let Ok(re) = Regex::new(pat) {
            if let Some(caps) = re.captures(&html) {
                let candidate = caps[1].replace("\\u002F", "/").replace("\\/", "/");
                if validate_url(&candidate, true).is_ok() {
                    return Some(candidate);
                }
            }
        }
    }

    // Fallback seguro: la URL de Tenor view ya es reconocida directamente por Discord como GIF
    Some(clean)
}

/// Resuelve cualquier enlace GIF externo incluido en el tweet (incluyendo enlaces acortados t.co).
async fn resolve_external_gif_from_urls(client: &Client, urls: &[String]) -> Option<String> {
    for raw in urls {
        let mut current = raw.clone();

        // Si es enlace acortado t.co / gph.is, seguir redirección de forma segura (con SSRF Guard)
        if let Ok(parsed) = url::Url::parse(&current) {
            let host = parsed.host_str().unwrap_or("").to_lowercase();
            if host == "t.co" || host == "gph.is" {
                if let Ok(safe) = validate_url(&current, true) {
                    if let Ok(resp) = client
                        .get(&safe)
                        .header("User-Agent", BROWSER_UA)
                        .send()
                        .await
                    {
                        current = resp.url().to_string();
                    }
                }
            }
        }

        if let Some(direct) = normalize_direct_gif_url(&current) {
            return Some(direct);
        }

        if is_tenor_page_url(&current) {
            if let Some(tenor_gif) = resolve_tenor_direct_gif(client, &current).await {
                return Some(tenor_gif);
            }
        }
    }
    None
}

async fn fetch_fxtwitter_tweet(client: &Client, tweet_id: &str) -> Option<Value> {
    let fx_url = format!("https://api.fxtwitter.com/status/{tweet_id}");
    let resp = client
        .get(&fx_url)
        .header("User-Agent", BROWSER_UA)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let data = resp.json::<Value>().await.ok()?;
    data.get("tweet").cloned()
}

struct FxTweetVideo {
    best_url: String,
    quality_urls: HashMap<String, String>,
    heights: Vec<u32>,
    thumb: String,
    dur: f64,
    is_gif: bool,
}

fn extract_video_from_fx_tweet(tweet: &Value) -> Option<FxTweetVideo> {
    let videos = tweet
        .pointer("/media/videos")
        .or_else(|| tweet.pointer("/quote/media/videos"))
        .and_then(|v| v.as_array())?;
    let first = videos.first()?;

    let mut quality_urls: HashMap<String, String> = HashMap::new();
    let mut heights = Vec::new();
    let dim_re = Regex::new(r"/(\d+)x(\d+)/").unwrap();

    if let Some(variants) = first.get("variants").and_then(|v| v.as_array()) {
        for v in variants {
            if let Some(u) = v.get("url").and_then(|s| s.as_str()) {
                if let Some(caps) = dim_re.captures(u) {
                    let d1: u32 = caps[1].parse().unwrap_or(0);
                    let d2: u32 = caps[2].parse().unwrap_or(0);
                    let h = d1.min(d2);
                    if h > 0 {
                        heights.push(h);
                        quality_urls.entry(h.to_string()).or_insert_with(|| u.to_string());
                    }
                }
            }
        }
    }

    let best_url = first.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if best_url.is_empty() {
        return None;
    }
    quality_urls.insert("best".to_string(), best_url.clone());

    let thumb = first
        .get("thumbnail_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let dur = first.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let is_gif = first.get("type").and_then(|v| v.as_str()) == Some("gif")
        || best_url.contains("/tweet_video/")
        || (dur > 0.0 && dur <= 6.0);

    Some(FxTweetVideo {
        best_url,
        quality_urls,
        heights,
        thumb,
        dur,
        is_gif,
    })
}

async fn fetch_vxtwitter_tweet(client: &Client, tweet_id: &str) -> Option<Value> {
    let vx_url = format!("https://api.vxtwitter.com/Twitter/status/{tweet_id}");
    let resp = client
        .get(&vx_url)
        .header("User-Agent", BROWSER_UA)
        .timeout(std::time::Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<Value>().await.ok()
}

pub async fn get_twitter_info(
    client: &Client,
    bins: &BinaryPaths,
    config: &AppConfigState,
    url: &str,
) -> Result<Value, String> {
    let tweet_id = extract_tweet_id(url);
    let x_sess = load_x_session(config);

    // 1. Consultar fxtwitter primero: rápido, entrega URLs directas limpias (video.twimg.com)
    //    y permite extraer enlaces GIF externos (Tenor, Giphy, .gif directo) incluso si no hay video de X.
    if let Some(ref tid) = tweet_id {
        if let Some(tweet) = fetch_fxtwitter_tweet(client, tid).await {
            let candidate_urls = collect_tweet_urls(&tweet);

            let title = tweet
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("Publicación en X")
                .chars()
                .take(180)
                .collect::<String>();
            let uploader = tweet
                .pointer("/author/name")
                .and_then(|v| v.as_str())
                .unwrap_or("Twitter User")
                .to_string();
            let uploader_handle = tweet
                .pointer("/author/screen_name")
                .and_then(|v| v.as_str())
                .map(|s| format!("@{s}"))
                .unwrap_or_default();
            let canonical_url = tweet
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or(url)
                .to_string();

            // Caso A: La publicación tiene video o GIF nativo de X (video.twimg.com)
            // Evitar peticiones HTTP extra a t.co cuando el tweet ya tiene media nativo (0ms extra).
            if let Some(FxTweetVideo {
                best_url,
                quality_urls,
                heights,
                thumb,
                dur,
                is_gif: is_native_gif,
            }) = extract_video_from_fx_tweet(&tweet)
            {
                let quick_external_gif = candidate_urls
                    .iter()
                    .find_map(|u| normalize_direct_gif_url(u));
                let (qualities, max_h) = build_quality_tiers(&heights, 720);
                let is_gif = is_native_gif || quick_external_gif.is_some();
                let gif_source = if quick_external_gif.is_some() {
                    Some("external")
                } else if is_native_gif {
                    Some("twitter_native")
                } else {
                    None
                };

                return Ok(json!({
                    "platform": "twitter",
                    "id": tweet.get("id").and_then(|v| v.as_str()).unwrap_or(tid),
                    "title": title,
                    "uploader": uploader,
                    "uploaderHandle": uploader_handle,
                    "thumbnail": thumb,
                    "duration": dur,
                    "durationFormatted": if is_native_gif { "GIF".to_string() } else { format_duration(dur) },
                    "url": canonical_url,
                    "directMediaUrl": best_url,
                    "directGifUrl": quick_external_gif,
                    "gifSource": gif_source,
                    "qualityUrls": quality_urls,
                    "isGif": is_gif,
                    "qualities": qualities,
                    "maxHeight": max_h,
                    "isSensitive": false
                }));
            }

            // Caso B: La publicación NO tiene video de X; resolver posibles enlaces externos (Tenor, Giphy, t.co -> .gif)
            if let Some(ext_gif) = resolve_external_gif_from_urls(client, &candidate_urls).await {
                let fallback_thumb = tweet
                    .pointer("/media/photos/0/url")
                    .or_else(|| tweet.pointer("/author/avatar_url"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(&ext_gif)
                    .to_string();

                return Ok(json!({
                    "platform": "twitter",
                    "id": tweet.get("id").and_then(|v| v.as_str()).unwrap_or(tid),
                    "title": title,
                    "uploader": uploader,
                    "uploaderHandle": uploader_handle,
                    "thumbnail": if ext_gif.to_lowercase().ends_with(".gif") { ext_gif.clone() } else { fallback_thumb },
                    "duration": 0,
                    "durationFormatted": "GIF Directo",
                    "url": canonical_url,
                    "directMediaUrl": ext_gif,
                    "directGifUrl": ext_gif,
                    "gifSource": "external",
                    "isGif": true,
                    "qualities": [],
                    "maxHeight": 0,
                    "isSensitive": false
                }));
            }
        }

        // 2. Respaldo rápido vía vxtwitter.com (cuando fxtwitter no devolvió video)
        if let Some(vx) = fetch_vxtwitter_tweet(client, tid).await {
            if let Some(media_arr) = vx.get("media_extended").and_then(|v| v.as_array()) {
                if let Some(vid) = media_arr.iter().find(|m| {
                    matches!(
                        m.get("type").and_then(|t| t.as_str()),
                        Some("video" | "gif")
                    )
                }) {
                    if let Some(best_url) = vid.get("url").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                        let is_gif = vid.get("type").and_then(|t| t.as_str()) == Some("gif")
                            || best_url.contains("/tweet_video/");
                        let dur = vid
                            .get("duration_millis")
                            .and_then(|v| v.as_f64())
                            .map(|ms| ms / 1000.0)
                            .unwrap_or(0.0);
                        let w = vid.pointer("/size/width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                        let h = vid.pointer("/size/height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                        let short_side = if w > 0 && h > 0 { w.min(h) } else { h };
                        let heights = if short_side >= 144 { vec![short_side] } else { vec![] };
                        let (qualities, max_h) = build_quality_tiers(&heights, 720);
                        let mut q_urls = HashMap::new();
                        q_urls.insert("best".to_string(), best_url.to_string());
                        if short_side >= 144 {
                            q_urls.insert(short_side.to_string(), best_url.to_string());
                        }
                        let vx_title = vx
                            .get("text")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Publicación en X")
                            .chars()
                            .take(180)
                            .collect::<String>();
                        let vx_user = vx.get("user_name").and_then(|v| v.as_str()).unwrap_or("Twitter User");
                        let vx_handle = vx
                            .get("user_screen_name")
                            .and_then(|v| v.as_str())
                            .map(|s| format!("@{s}"))
                            .unwrap_or_default();

                        return Ok(json!({
                            "platform": "twitter",
                            "id": vx.get("tweetID").and_then(|v| v.as_str()).unwrap_or(tid),
                            "title": vx_title,
                            "uploader": vx_user,
                            "uploaderHandle": vx_handle,
                            "thumbnail": vid.get("thumbnail_url").and_then(|v| v.as_str()).unwrap_or(""),
                            "duration": dur,
                            "durationFormatted": if is_gif { "GIF".to_string() } else { format_duration(dur) },
                            "url": vx.get("tweetURL").and_then(|v| v.as_str()).unwrap_or(url),
                            "directMediaUrl": best_url,
                            "directGifUrl": Value::Null,
                            "gifSource": if is_gif { Some("twitter_native") } else { None },
                            "qualityUrls": q_urls,
                            "isGif": is_gif,
                            "qualities": qualities,
                            "maxHeight": max_h,
                            "isSensitive": false
                        }));
                    }
                }
            }
        }
    }

    // 3. Respaldo vía yt-dlp (-4 IPv4 forzado, inyectando cookies locales de X si el usuario conectó su cuenta)
    let _cookie_guard = create_x_netscape_cookies(&config.temp_dir, &x_sess);
    let cookie_path_str = _cookie_guard
        .as_ref()
        .map(|c| c.path.to_string_lossy().to_string());
    let extra_args: Vec<&str> = match cookie_path_str.as_deref() {
        Some(p) => vec!["--cookies", p],
        None => vec![],
    };

    match inspect_ytdlp_json(bins, url, &extra_args, 30).await {
        Ok(info) => {
            let heights = extract_heights(&info);
            let (qualities, max_h) = build_quality_tiers(&heights, 720);
            let dur = info.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);

            // Extraer enlaces MP4 progresivos directos desde `formats` (evita re-ejecutar yt-dlp y HLS lento)
            let mut q_urls: HashMap<String, String> = HashMap::new();
            let mut best_by_height: HashMap<u32, (u64, String)> = HashMap::new();
            let mut overall_best: Option<(u32, u64, String)> = None;
            if let Some(formats) = info.get("formats").and_then(|v| v.as_array()) {
                for f in formats {
                    let f_url = f.get("url").and_then(|v| v.as_str()).unwrap_or("");
                    let proto = f.get("protocol").and_then(|v| v.as_str()).unwrap_or("");
                    let ext = f.get("ext").and_then(|v| v.as_str()).unwrap_or("");
                    let vcodec = f.get("vcodec").and_then(|v| v.as_str()).unwrap_or("");
                    if !is_direct_progressive_mp4(f_url)
                        || proto.contains("m3u8")
                        || (!ext.is_empty() && !ext.eq_ignore_ascii_case("mp4"))
                        || vcodec == "none"
                    {
                        continue;
                    }
                    let w = f.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    let h = f.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    let short_side = if w > 0 && h > 0 { w.min(h) } else { h };
                    let tbr = f
                        .get("tbr")
                        .or_else(|| f.get("vbr"))
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0) as u64;
                    if short_side >= 144 {
                        let replace = best_by_height
                            .get(&short_side)
                            .map(|(old_tbr, _)| tbr >= *old_tbr)
                            .unwrap_or(true);
                        if replace {
                            best_by_height.insert(short_side, (tbr, f_url.to_string()));
                        }
                    }
                    let replace_overall = overall_best
                        .as_ref()
                        .map(|(oh, ot, _)| short_side > *oh || (short_side == *oh && tbr >= *ot))
                        .unwrap_or(true);
                    if replace_overall {
                        overall_best = Some((short_side, tbr, f_url.to_string()));
                    }
                }
            }
            for (h, (_, u)) in &best_by_height {
                q_urls.insert(h.to_string(), u.clone());
            }
            // Solo usar el MP4 progresivo para "best" si iguala la resolución máxima real (nunca sacrificar 1080p/2K HLS por un 720p MP4)
            let progressive_best = overall_best
                .filter(|(prog_h, _, _)| max_h == 0 || *prog_h >= max_h)
                .map(|(_, _, u)| u);
            if let Some(ref u) = progressive_best {
                q_urls.insert("best".to_string(), u.clone());
            }

            let direct_url = progressive_best.or_else(|| {
                info.get("url")
                    .and_then(|v| v.as_str())
                    .filter(|u| !u.is_empty() && !u.to_lowercase().contains(".m3u8"))
                    .map(|s| s.to_string())
            });
            let is_gif = direct_url
                .as_deref()
                .map(|u| u.contains("/tweet_video/") || u.to_lowercase().ends_with(".gif"))
                .unwrap_or(false)
                || (dur > 0.0 && dur <= 6.0);
            let direct_gif = direct_url
                .as_deref()
                .filter(|u| u.to_lowercase().ends_with(".gif"))
                .map(|s| s.to_string());

            Ok(json!({
                "platform": "twitter",
                "id": info.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                "title": info.get("description").or_else(|| info.get("title")).and_then(|v| v.as_str()).unwrap_or("Video de X").chars().take(180).collect::<String>(),
                "uploader": info.get("uploader").and_then(|v| v.as_str()).unwrap_or("Twitter User"),
                "uploaderHandle": info.get("uploader_id").and_then(|v| v.as_str()).map(|s| format!("@{s}")).unwrap_or_default(),
                "thumbnail": info.get("thumbnail").and_then(|v| v.as_str()).unwrap_or(""),
                "duration": dur,
                "durationFormatted": if is_gif { "GIF".to_string() } else { format_duration(dur) },
                "url": info.get("webpage_url").and_then(|v| v.as_str()).unwrap_or(url),
                "directMediaUrl": direct_url,
                "directGifUrl": direct_gif,
                "gifSource": if direct_gif.is_some() { Some("external") } else if is_gif { Some("twitter_native") } else { None },
                "qualityUrls": if q_urls.is_empty() { Value::Null } else { json!(q_urls) },
                "isGif": is_gif,
                "qualities": qualities,
                "maxHeight": max_h,
                "isSensitive": info.get("age_limit").and_then(|v| v.as_u64()).unwrap_or(0) >= 18
            }))
        }
        Err(yt_err) => {
            Err(friendly_twitter_error(Some(&yt_err), x_sess.active))
        }
    }
}

/// Convierte un GIF nativo de X (`video.twimg.com/tweet_video/*.mp4`) o clip corto a un archivo `.gif`
/// real optimizado con FFmpeg y lo aloja en `files.catbox.moe` para obtener un enlace directo `.gif`
/// que Discord y otras plataformas reconocen y animan automáticamente sin pasar por X.
pub async fn create_shareable_gif_link(
    client: &Client,
    bins: &BinaryPaths,
    media_url: &str,
    title: &str,
    temp_dir: &Path,
    dm: Arc<DownloadManager>,
) -> Result<String, String> {
    let clean_url = validate_url(media_url, true)?;

    // Si ya es una URL .gif directa (Tenor / Giphy / Catbox / etc.), devolverla sin reconvertir
    if let Some(direct) = normalize_direct_gif_url(&clean_url) {
        return Ok(direct);
    }

    let _ = fs::create_dir_all(temp_dir);
    let stamp = Utc::now().timestamp_millis();
    let temp_video = temp_dir.join(format!("x_gif_src_{stamp}.mp4"));

    // 1. Descargar el MP4 fuente (normalmente < 5 MB en GIFs de X)
    let resp = client
        .get(&clean_url)
        .header("User-Agent", BROWSER_UA)
        .send()
        .await
        .map_err(|e| format!("No se pudo descargar el clip de X: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("El servidor de X devolvió HTTP {}.", resp.status().as_u16()));
    }
    if let Some(len) = resp.content_length() {
        if len as usize > 40 * 1024 * 1024 {
            return Err("El video es demasiado grande para generar enlace GIF compartible (máx. 40 MB).".to_string());
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Error leyendo clip de X: {e}"))?;
    if bytes.len() > 40 * 1024 * 1024 {
        return Err("El video supera el límite de 40 MB para enlace GIF.".to_string());
    }
    verify_safe_media_bytes(&bytes, false)?;
    fs::write(&temp_video, &bytes).map_err(|e| format!("Error guardando clip temporal: {e}"))?;

    // 2. Convertir localmente a GIF optimizado con paleta Lanczos (480px @ 15fps, ideal para Discord)
    let (_cancel_tx, cancel_rx) = watch::channel(false);
    let gif_res = convert_video_to_gif(
        bins,
        GifOptions {
            input_path: temp_video.clone(),
            output_dir: temp_dir.to_path_buf(),
            quality: "medium".to_string(),
            start_time: "00:00:00".to_string(),
            duration: 15,
            base_name: sanitize_filename(title, "x_gif", 40),
        },
        dm,
        "gif_link_gen",
        cancel_rx,
    )
    .await;
    let _ = fs::remove_file(&temp_video);

    let gif_path = gif_res?;
    let gif_bytes = fs::read(&gif_path).map_err(|e| format!("Error leyendo GIF generado: {e}"))?;
    let _ = fs::remove_file(&gif_path);

    if gif_bytes.len() > MAX_GIF_FILE_BYTES {
        return Err("El GIF generado supera los 25 MB recomendados para compartir.".to_string());
    }
    verify_safe_media_bytes(&gif_bytes, true)?;

    // 3. Subir el .gif a catbox.moe mediante multipart/form-data puro (sin dependencias extra)
    let boundary = format!("----MediaDownloaderUltraGif{stamp}");
    let mut body: Vec<u8> = Vec::with_capacity(gif_bytes.len() + 512);
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"reqtype\"\r\n\r\nfileupload\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"fileToUpload\"; filename=\"x_animation.gif\"\r\nContent-Type: image/gif\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(&gif_bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let upload_resp = client
        .post("https://catbox.moe/user/api.php")
        .header("User-Agent", BROWSER_UA)
        .header(
            "Content-Type",
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Error subiendo GIF para generar enlace directo: {e}"))?;

    if !upload_resp.status().is_success() {
        return Err(format!(
            "El servicio de enlace directo devolvió HTTP {}.",
            upload_resp.status().as_u16()
        ));
    }

    let returned_url = upload_resp
        .text()
        .await
        .map_err(|e| format!("Error leyendo enlace GIF generado: {e}"))?
        .trim()
        .to_string();

    if !returned_url.starts_with("https://files.catbox.moe/")
        || !returned_url.to_lowercase().ends_with(".gif")
    {
        return Err(format!(
            "Respuesta inesperada al generar enlace GIF directo: {returned_url}"
        ));
    }

    Ok(returned_url)
}

fn is_direct_progressive_mp4(raw: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let path_lower = parsed.path().to_lowercase();
    path_lower.ends_with(".mp4") && !path_lower.contains(".m3u8")
}

struct DirectTwitterOpts<'a> {
    media_url: &'a str,
    mode: &'a str,
    audio_format: &'a str,
    title: &'a str,
    output_dir: &'a Path,
    temp_dir: &'a Path,
}

/// Descarga directa nativa en Rust para enlaces MP4 progresivos de X (`video.twimg.com/...mp4`),
/// arrancando en ~0.2s con progreso en tiempo real sin esperar el arranque de `yt-dlp.exe`.
async fn download_direct_twitter_mp4(
    client: &Client,
    bins: &BinaryPaths,
    opts: DirectTwitterOpts<'_>,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let DirectTwitterOpts {
        media_url,
        mode,
        audio_format,
        title,
        output_dir,
        temp_dir,
    } = opts;
    if *cancel_rx.borrow() {
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    dm.update_job(job_id, |j| {
        j.status = "downloading".to_string();
        j.percent = 2.0;
        j.message = Some("Conectando con servidor directo de X...".to_string());
    });

    let mut resp = client
        .get(media_url)
        .header("User-Agent", BROWSER_UA)
        .header("Referer", "https://x.com/")
        .send()
        .await
        .map_err(|e| format!("Error conectando con video directo de X: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {} al descargar video directo de X.", resp.status().as_u16()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let staging = TempStagingDir::new(temp_dir, job_id);
    let safe_base = sanitize_filename(title, "Video_X", 100);
    let staged_mp4 = staging.path.join(format!("{safe_base}.mp4"));

    let mut file = tokio::fs::File::create(&staged_mp4)
        .await
        .map_err(|e| format!("Error creando archivo temporal: {e}"))?;

    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut downloaded: u64 = 0;
    let max_pct = if mode == "video" { 98.0 } else { 78.0 };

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
                        file.write_all(&chunk)
                            .await
                            .map_err(|e| format!("Error guardando video de X: {e}"))?;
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
                            let (pct, eta) = if total_bytes > 0 {
                                let ratio = (downloaded as f64 / total_bytes as f64).min(1.0);
                                let rem = total_bytes.saturating_sub(downloaded) as f64 / bps.max(1.0);
                                (
                                    (ratio * max_pct).max(3.0),
                                    format!("{:02}:{:02}", (rem as u64) / 60, (rem as u64) % 60),
                                )
                            } else {
                                (45.0, "--:--".to_string())
                            };
                            dm.update_job(job_id, |j| {
                                j.status = "downloading".to_string();
                                j.percent = pct;
                                j.speed = speed.clone();
                                j.eta = eta;
                                j.message = Some(format!("Descargando... {pct:.1}% ({speed})"));
                            });
                        }
                    }
                    Err(e) => {
                        drop(file);
                        remove_dir_with_retry(&staging.path).await;
                        return Err(format!("Error recibiendo datos de X: {e}"));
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

    if mode == "gif" {
        let gif_res = convert_video_to_gif(
            bins,
            GifOptions {
                input_path: staged_mp4.clone(),
                output_dir: output_dir.to_path_buf(),
                quality: "medium".to_string(),
                start_time: "00:00:00".to_string(),
                duration: 15,
                base_name: title.to_string(),
            },
            dm,
            job_id,
            cancel_rx,
        )
        .await;
        remove_dir_with_retry(&staging.path).await;
        return gif_res;
    }

    if mode == "audio" {
        dm.update_job(job_id, |j| {
            j.status = "processing".to_string();
            j.percent = 88.0;
            j.message = Some(format!(
                "Extrayendo audio {} con FFmpeg...",
                audio_format.to_uppercase()
            ));
        });
        let staged_audio = staging.path.join(format!("{safe_base}.{audio_format}"));
        let mut ff = Command::new(&bins.ffmpeg_cmd);
        configure_hidden_command(&mut ff);
        ff.args(["-y", "-i"]).arg(&staged_mp4).args(["-vn"]);
        match audio_format {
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
        ff.arg(&staged_audio)
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        let mut child = ff
            .spawn()
            .map_err(|e| format!("Error iniciando FFmpeg para audio de X: {e}"))?;

        let ok = tokio::select! {
            _ = cancel_rx.changed() => {
                kill_child_tree(&mut child).await;
                remove_dir_with_retry(&staging.path).await;
                return Err("Descarga cancelada por el usuario.".to_string());
            }
            st = child.wait() => st.map(|s| s.success()).unwrap_or(false)
        };

        if !ok || !staged_audio.exists() {
            remove_dir_with_retry(&staging.path).await;
            return Err("Este video de X no contiene pista de audio extraíble.".to_string());
        }
        let final_audio = move_file_to_dir(&staged_audio, output_dir)?;
        remove_dir_with_retry(&staging.path).await;
        return Ok(final_audio);
    }

    let final_mp4 = move_file_to_dir(&staged_mp4, output_dir)?;
    remove_dir_with_retry(&staging.path).await;
    Ok(final_mp4)
}

pub struct TwitterDownloadOpts {
    pub url: String,
    pub mode: String,
    pub quality: String,
    pub audio_format: String,
    pub title: String,
    pub output_dir: PathBuf,
    pub temp_dir: PathBuf,
    pub direct_media_url: Option<String>,
    pub quality_urls: Option<HashMap<String, String>>,
    pub session: TwitterSession,
}

pub async fn download_twitter(
    client: &Client,
    bins: &BinaryPaths,
    opts: TwitterDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let TwitterDownloadOpts {
        url,
        mode,
        quality,
        audio_format,
        title,
        output_dir,
        temp_dir,
        direct_media_url,
        quality_urls,
        session,
    } = opts;
    let target_url = quality_urls
        .as_ref()
        .and_then(|m| m.get(&quality).or_else(|| m.get("best")).cloned())
        .or(direct_media_url)
        .unwrap_or_else(|| url.clone());
    let cookie_guard = create_x_netscape_cookies(&temp_dir, &session);
    let cookies_path = cookie_guard.as_ref().map(|c| c.path.clone());

    // Si es un GIF externo directo (.gif), descargarlo directo sin pasar por yt-dlp/FFmpeg
    if target_url.to_lowercase().contains(".gif")
        && url::Url::parse(&target_url)
            .ok()
            .map(|u| u.path().to_lowercase().ends_with(".gif"))
            .unwrap_or(false)
    {
        dm.update_job(job_id, |j| {
            j.status = "downloading".to_string();
            j.percent = 40.0;
            j.message = Some("Descargando GIF directo original...".to_string());
        });
        let resp = client
            .get(&target_url)
            .header("User-Agent", BROWSER_UA)
            .send()
            .await
            .map_err(|e| format!("Error descargando GIF directo: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Error HTTP {} descargando GIF.", resp.status().as_u16()));
        }
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        if bytes.len() > MAX_GIF_FILE_BYTES {
            return Err("El GIF supera el tamaño máximo permitido (25 MB).".to_string());
        }
        verify_safe_media_bytes(&bytes, true)?;
        let _ = fs::create_dir_all(&output_dir);
        let clean = sanitize_filename(&title, "X_GIF", 80);
        let dest = output_dir.join(format!("{clean}_{}.gif", Utc::now().timestamp_millis()));
        fs::write(&dest, &bytes).map_err(|e| format!("Error guardando GIF: {e}"))?;
        return Ok(dest);
    }

    // Ruta ultrarrápida nativa en Rust (~0.2s) si tenemos URL progresiva MP4 directa (video.twimg.com)
    if is_direct_progressive_mp4(&target_url) {
        match download_direct_twitter_mp4(
            client,
            bins,
            DirectTwitterOpts {
                media_url: &target_url,
                mode: &mode,
                audio_format: &audio_format,
                title: &title,
                output_dir: &output_dir,
                temp_dir: &temp_dir,
            },
            dm.clone(),
            job_id,
            cancel_rx.clone(),
        )
        .await
        {
            Ok(path) => {
                drop(cookie_guard);
                return Ok(path);
            }
            Err(e) if e.contains("cancelada") || e.contains("pista de audio") => {
                drop(cookie_guard);
                return Err(e);
            }
            Err(_) => {
                // Si el enlace firmado expiró o falló HTTP, caer suavemente a yt-dlp (-N 8) con la URL del tweet
            }
        }
    }

    let fallback_url = if is_direct_progressive_mp4(&target_url) {
        url
    } else {
        target_url
    };

    if mode == "gif" {
        let gif_temp_dir = dm.config.temp_dir.clone();
        let _ = std::fs::create_dir_all(&gif_temp_dir);
        let temp_video = run_ytdlp_download(
            bins,
            YtDlpDownloadOpts {
                url: fallback_url,
                mode: "video".to_string(),
                quality: "best".to_string(),
                audio_format: "mp3".to_string(),
                output_dir: gif_temp_dir,
                embed_thumbnail: false,
                no_check_certs: false,
                cookies_file: cookies_path.clone(),
            },
            dm.clone(),
            job_id,
            cancel_rx.clone(),
        )
        .await?;

        let gif_path = convert_video_to_gif(
            bins,
            GifOptions {
                input_path: temp_video.clone(),
                output_dir,
                quality: "medium".to_string(),
                start_time: "00:00:00".to_string(),
                duration: 15,
                base_name: title,
            },
            dm,
            job_id,
            cancel_rx,
        )
        .await;

        let _ = std::fs::remove_file(&temp_video);
        drop(cookie_guard);
        return gif_path;
    }

    let res = run_ytdlp_download(
        bins,
        YtDlpDownloadOpts {
            url: fallback_url,
            mode,
            quality,
            audio_format,
            output_dir,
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
    fn test_normalize_direct_gif_url() {
        assert_eq!(
            normalize_direct_gif_url("https://media1.tenor.com/m/abc123/funny.gif"),
            Some("https://media1.tenor.com/m/abc123/funny.gif".to_string())
        );
        assert_eq!(
            normalize_direct_gif_url("https://giphy.com/gifs/cat-dance-3o7abKhOpu0NwenH3O"),
            Some("https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif".to_string())
        );
        assert_eq!(
            normalize_direct_gif_url("https://i.imgur.com/abc1234.gifv"),
            Some("https://i.imgur.com/abc1234.gif".to_string())
        );
        assert_eq!(
            normalize_direct_gif_url("https://x.com/user/status/123456"),
            None
        );
    }

    #[test]
    fn test_collect_tweet_urls_from_facets_and_text() {
        let tweet = json!({
            "text": "mira esto https://t.co/xyz123",
            "raw_text": {
                "facets": [
                    {
                        "original": "https://t.co/xyz123",
                        "replacement": "https://tenor.com/view/cat-gif-12345"
                    }
                ]
            }
        });
        let found = collect_tweet_urls(&tweet);
        assert!(found.iter().any(|u| u == "https://tenor.com/view/cat-gif-12345"));
    }

    #[test]
    fn test_extract_x_cookie_map_and_friendly_nsfw_error() {
        let m = extract_x_cookie_map("guest_id=v1; auth_token=0123456789abcdef0123456789abcdef; ct0=abcdef0123456789abcdef0123456789;");
        assert_eq!(m.get("auth_token").map(|s| s.as_str()), Some("0123456789abcdef0123456789abcdef"));
        assert_eq!(m.get("ct0").map(|s| s.as_str()), Some("abcdef0123456789abcdef0123456789"));

        let msg_no_sess = friendly_twitter_error(Some("ERROR: [twitter] NSFW tweet requires authentication"), false);
        assert!(msg_no_sess.contains("+18") && msg_no_sess.contains("auth_token"));

        let msg_with_sess = friendly_twitter_error(Some("ERROR: [twitter] NSFW tweet requires authentication"), true);
        assert!(msg_with_sess.contains("expiró") || msg_with_sess.contains("Actualiza"));
    }
}
