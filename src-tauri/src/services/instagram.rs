use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock, RwLock};

use chrono::Utc;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::sync::watch;
use tokio::time::{sleep, Duration};
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

use crate::config::{AppConfigState, BinaryPaths};
use crate::download_manager::DownloadManager;
use crate::models::{InstagramHighlight, InstagramMediaItem, InstagramSession};
use crate::security::verify_safe_media_bytes;
use crate::services::ytdlp::{
    inspect_ytdlp_json, move_file_to_dir, remove_dir_with_retry, run_ytdlp_download,
    stream_direct_http_to_file, DirectStreamOpts, TempStagingDir, YtDlpDownloadOpts,
};
use crate::utils::{decode_html_entities, sanitize_filename};

const IG_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IG_APP_ID: &str = "936619743392459";
const IG_ASBD_ID: &str = "129477";
const MAX_IG_MEDIA_BYTES: usize = 200 * 1024 * 1024;

#[derive(Debug, Clone)]
struct IgRelayDocIds {
    profile_info: String,
    profile_posts: String,
    profile_reels: String,
    highlights_tray: String,
    stories_standalone: String,
}

impl Default for IgRelayDocIds {
    fn default() -> Self {
        Self {
            profile_info: "29320148811012143".to_string(),
            profile_posts: "30256722173933552".to_string(),
            profile_reels: "29460803340213850".to_string(),
            highlights_tray: "29801247896135976".to_string(),
            stories_standalone: "39989351314045574".to_string(),
        }
    }
}

#[derive(Debug, Clone)]
struct IgWebTokens {
    csrf: String,
    lsd: String,
    fb_dtsg: String,
    sid_fingerprint: String,
    fetched_at: i64,
}

#[derive(Debug, Default)]
struct IgPolarisCache {
    doc_ids: IgRelayDocIds,
    tokens: Option<IgWebTokens>,
}

static IG_POLARIS_CACHE: OnceLock<RwLock<IgPolarisCache>> = OnceLock::new();

fn polaris_cache() -> &'static RwLock<IgPolarisCache> {
    IG_POLARIS_CACHE.get_or_init(|| RwLock::new(IgPolarisCache::default()))
}

fn extract_ds_user_id(sid: &str) -> String {
    let trimmed = sid.trim();
    if let Some(prefix) = trimmed.split("%3A").next().filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit())) {
        return prefix.to_string();
    }
    if let Some(prefix) = trimmed.split(':').next().filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit())) {
        return prefix.to_string();
    }
    String::new()
}

fn build_ig_cookie_header(sid: &str, csrf: Option<&str>) -> String {
    let ds_uid = extract_ds_user_id(sid);
    let mut parts = Vec::with_capacity(3);
    if let Some(c) = csrf.filter(|s| !s.is_empty()) {
        parts.push(format!("csrftoken={c}"));
    }
    if !ds_uid.is_empty() {
        parts.push(format!("ds_user_id={ds_uid}"));
    }
    parts.push(format!("sessionid={}", sid.trim()));
    parts.join("; ")
}

fn sid_fingerprint(sid: &str) -> String {
    let s = sid.trim();
    let head: String = s.chars().take(12).collect();
    let tail: String = s.chars().rev().take(6).collect();
    format!("{}:{}:{}", s.len(), head, tail)
}

fn extract_tokens_from_html(html: &str, sid: &str) -> Option<IgWebTokens> {
    let csrf_re = Regex::new(r#""csrf_token":"([^"]+)""#).ok()?;
    let lsd_re = Regex::new(r#"\["LSD",\[\],\{"token":"([^"]+)"\}"#).ok()?;
    let dtsg_re = Regex::new(r#""DTSGInitialData",\[\],\{"token":"([^"]+)"\}"#).ok()?;

    let csrf = csrf_re.captures(html)?.get(1)?.as_str().to_string();
    let lsd = lsd_re.captures(html)?.get(1)?.as_str().to_string();
    let fb_dtsg = dtsg_re
        .captures(html)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
        .unwrap_or_default();

    if csrf.is_empty() || lsd.is_empty() {
        return None;
    }

    Some(IgWebTokens {
        csrf,
        lsd,
        fb_dtsg,
        sid_fingerprint: sid_fingerprint(sid),
        fetched_at: Utc::now().timestamp(),
    })
}

fn extract_profile_id_from_html(html: &str) -> Option<String> {
    for pat in [
        r#""profile_id":"(\d+)""#,
        r#""page_id":"profilePage_(\d+)""#,
        r#""props":\{"id":"(\d+)""#,
    ] {
        if let Ok(re) = Regex::new(pat) {
            if let Some(c) = re.captures(html) {
                let id = c[1].to_string();
                if !id.is_empty() {
                    return Some(id);
                }
            }
        }
    }
    None
}

async fn ensure_web_tokens(client: &Client, sid: &str) -> Option<IgWebTokens> {
    let fp = sid_fingerprint(sid);
    let now = Utc::now().timestamp();
    if let Ok(guard) = polaris_cache().read() {
        if let Some(t) = &guard.tokens {
            if t.sid_fingerprint == fp && (now - t.fetched_at) < 600 {
                return Some(t.clone());
            }
        }
    }

    let resp = client
        .get("https://www.instagram.com/")
        .header("User-Agent", IG_UA)
        .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
        .header("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
        .header("Sec-Fetch-Dest", "document")
        .header("Sec-Fetch-Mode", "navigate")
        .header("Sec-Fetch-Site", "none")
        .header("Sec-Fetch-User", "?1")
        .header("Cookie", build_ig_cookie_header(sid, None))
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }
    let html = resp.text().await.ok()?;
    let tokens = extract_tokens_from_html(&html, sid)?;
    if let Ok(mut guard) = polaris_cache().write() {
        guard.tokens = Some(tokens.clone());
    }
    Some(tokens)
}

/// Auto-actualiza los `doc_id`s de Polaris GraphQL desde los bundles estáticos de `static.cdninstagram.com`
/// si Meta los rota en el futuro.
async fn refresh_doc_ids_from_html(client: &Client, html: &str) -> IgRelayDocIds {
    let mut updated = polaris_cache()
        .read()
        .map(|g| g.doc_ids.clone())
        .unwrap_or_default();

    let Ok(tag_re) = Regex::new(r#"(?i)<(?:script|link)[^>]+data-bootloader-hash="[^"]+"[^>]+(?:src|href)="([^"]+\.js[^"]*)""#) else {
        return updated;
    };
    let Ok(op_re) = Regex::new(r#"__d\("([A-Za-z0-9_]+_instagramRelayOperation)"[^\{]{0,120}\{[^\}]*?exports="(\d{15,20})""#) else {
        return updated;
    };

    let mut urls: Vec<String> = Vec::new();
    for cap in tag_re.captures_iter(html) {
        let u = cap[1].replace("&amp;", "&");
        if u.starts_with("https://static.cdninstagram.com/") && !urls.contains(&u) {
            urls.push(u);
        }
    }

    let mut found_any = false;
    for u in urls.into_iter().take(8) {
        let Ok(resp) = client
            .get(&u)
            .header("User-Agent", IG_UA)
            .timeout(Duration::from_secs(8))
            .send()
            .await
        else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        // Evitar leer bundles gigantes de >1.2 MB si ya encontramos los 4 principales en el bundle ligero (~280 KB)
        if resp.content_length().map(|l| l > 1_500_000).unwrap_or(false) {
            continue;
        }
        let Ok(js) = resp.text().await else {
            continue;
        };
        for cap in op_re.captures_iter(&js) {
            let op_name = &cap[1];
            let doc_id = cap[2].to_string();
            match op_name {
                "PolarisProfilePageContentQuery_instagramRelayOperation" => {
                    updated.profile_info = doc_id;
                    found_any = true;
                }
                "PolarisProfilePostsQuery_instagramRelayOperation" => {
                    updated.profile_posts = doc_id;
                    found_any = true;
                }
                "PolarisProfileReelsTabContentQuery_instagramRelayOperation" => {
                    updated.profile_reels = doc_id;
                    found_any = true;
                }
                "PolarisProfileStoryHighlightsTrayContentQuery_instagramRelayOperation" => {
                    updated.highlights_tray = doc_id;
                    found_any = true;
                }
                "PolarisStoriesV3ReelPageStandaloneQuery_instagramRelayOperation" => {
                    updated.stories_standalone = doc_id;
                    found_any = true;
                }
                _ => {}
            }
        }
        if found_any {
            break;
        }
    }

    if found_any {
        if let Ok(mut guard) = polaris_cache().write() {
            guard.doc_ids = updated.clone();
        }
    }
    updated
}

async fn call_polaris_graphql(
    client: &Client,
    sid: &str,
    tokens: &IgWebTokens,
    friendly_name: &str,
    doc_id: &str,
    variables: Value,
    referer: &str,
) -> Option<Value> {
    let vars_str = serde_json::to_string(&variables).ok()?;
    let resp = client
        .post("https://www.instagram.com/graphql/query")
        .header("User-Agent", IG_UA)
        .header("Accept", "*/*")
        .header("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
        .header("X-IG-App-ID", IG_APP_ID)
        .header("X-CSRFToken", &tokens.csrf)
        .header("X-FB-LSD", &tokens.lsd)
        .header("X-FB-Friendly-Name", friendly_name)
        .header("X-ASBD-ID", IG_ASBD_ID)
        .header("Origin", "https://www.instagram.com")
        .header("Referer", referer)
        .header("Sec-Fetch-Dest", "empty")
        .header("Sec-Fetch-Mode", "cors")
        .header("Sec-Fetch-Site", "same-origin")
        .header("Cookie", build_ig_cookie_header(sid, Some(&tokens.csrf)))
        .form(&[
            ("fb_dtsg", tokens.fb_dtsg.as_str()),
            ("lsd", tokens.lsd.as_str()),
            ("fb_api_caller_class", "RelayModern"),
            ("fb_api_req_friendly_name", friendly_name),
            ("variables", vars_str.as_str()),
            ("server_timestamps", "true"),
            ("doc_id", doc_id),
        ])
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }
    resp.json::<Value>().await.ok()
}

pub fn load_ig_session(config: &AppConfigState) -> InstagramSession {
    if config.ig_session_file.exists() {
        if let Ok(raw) = fs::read_to_string(&config.ig_session_file) {
            if let Ok(sess) = serde_json::from_str::<InstagramSession>(&raw) {
                if sess.active && sess.session_id.as_deref().map(|s| !s.is_empty()).unwrap_or(false) {
                    return sess;
                }
            }
        }
    }
    InstagramSession::default()
}

pub fn save_ig_session(config: &AppConfigState, sess: &InstagramSession) -> Result<(), String> {
    if let Some(parent) = config.ig_session_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(sess).map_err(|e| e.to_string())?;
    fs::write(&config.ig_session_file, json).map_err(|e| e.to_string())
}

pub fn logout_ig_session(config: &AppConfigState) {
    let _ = fs::remove_file(&config.ig_session_file);
    if let Ok(mut guard) = polaris_cache().write() {
        guard.tokens = None;
    }
}

fn detect_profile_username(raw_url: &str) -> Option<String> {
    let parsed = url::Url::parse(raw_url).ok()?;
    let segs: Vec<&str> = parsed
        .path_segments()
        .map(|s| s.filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();
    if segs.len() == 1 {
        let candidate = segs[0];
        let reserved = [
            "explore", "reels", "stories", "direct", "accounts", "developer", "p", "reel", "tv",
        ];
        if !reserved.contains(&candidate) {
            return Some(candidate.to_string());
        }
    }
    // También soportar instagram.com/usuario/reels/ o instagram.com/stories/usuario/
    if segs.len() >= 2 && segs[0].eq_ignore_ascii_case("stories") {
        let candidate = segs[1];
        if !candidate.eq_ignore_ascii_case("highlights") && !candidate.is_empty() {
            return Some(candidate.to_string());
        }
    }
    if segs.len() == 2 && matches!(segs[1], "reels" | "tagged" | "channel") {
        let candidate = segs[0];
        if !matches!(candidate, "explore" | "accounts" | "direct" | "p" | "reel") {
            return Some(candidate.to_string());
        }
    }
    None
}

/// Selecciona el video con la resolución nativa más alta (`width * height`) de `video_versions`.
pub fn pick_best_video_version(node: &Value) -> Option<(String, Option<u64>, Option<u64>)> {
    if let Some(arr) = node.get("video_versions").and_then(|v| v.as_array()) {
        let mut best: Option<(String, u64, u64, u64)> = None;
        for v in arr {
            let Some(u) = v.get("url").and_then(|s| s.as_str()).filter(|s| !s.is_empty()) else {
                continue;
            };
            let w = v.get("width").and_then(|n| n.as_u64()).unwrap_or(0);
            let h = v.get("height").and_then(|n| n.as_u64()).unwrap_or(0);
            let area = w.saturating_mul(h);
            let replace = match &best {
                None => true,
                Some((_, _, _, best_area)) => area > *best_area,
            };
            if replace {
                best = Some((u.to_string(), w, h, area));
            }
        }
        if let Some((u, w, h, _)) = best {
            return Some((u, (w > 0).then_some(w), (h > 0).then_some(h)));
        }
    }

    if let Some(u) = node.get("video_url").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        let w = node.pointer("/dimensions/width").or_else(|| node.get("original_width")).and_then(|n| n.as_u64());
        let h = node.pointer("/dimensions/height").or_else(|| node.get("original_height")).and_then(|n| n.as_u64());
        return Some((u.to_string(), w, h));
    }
    None
}

/// Selecciona la imagen con la resolución nativa más alta sin compresión extra (`image_versions2.candidates` / `display_resources`).
pub fn pick_best_image_candidate(node: &Value) -> Option<(String, Option<u64>, Option<u64>)> {
    let mut best: Option<(String, u64, u64, u64)> = None;

    if let Some(arr) = node.pointer("/image_versions2/candidates").and_then(|v| v.as_array()) {
        for c in arr {
            let Some(u) = c.get("url").and_then(|s| s.as_str()).filter(|s| !s.is_empty()) else {
                continue;
            };
            let w = c.get("width").and_then(|n| n.as_u64()).unwrap_or(0);
            let h = c.get("height").and_then(|n| n.as_u64()).unwrap_or(0);
            let area = w.saturating_mul(h);
            if best.as_ref().map(|(_, _, _, ba)| area > *ba).unwrap_or(true) {
                best = Some((u.to_string(), w, h, area));
            }
        }
    }

    if let Some(arr) = node.get("display_resources").and_then(|v| v.as_array()) {
        for c in arr {
            let Some(u) = c.get("src").and_then(|s| s.as_str()).filter(|s| !s.is_empty()) else {
                continue;
            };
            let w = c.get("config_width").and_then(|n| n.as_u64()).unwrap_or(0);
            let h = c.get("config_height").and_then(|n| n.as_u64()).unwrap_or(0);
            let area = w.saturating_mul(h);
            if best.as_ref().map(|(_, _, _, ba)| area > *ba).unwrap_or(true) {
                best = Some((u.to_string(), w, h, area));
            }
        }
    }

    if let Some((u, w, h, _)) = best {
        return Some((u, (w > 0).then_some(w), (h > 0).then_some(h)));
    }

    if let Some(u) = node
        .get("display_url")
        .or_else(|| node.get("thumbnail_src"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        let w = node.pointer("/dimensions/width").or_else(|| node.get("original_width")).and_then(|n| n.as_u64());
        let h = node.pointer("/dimensions/height").or_else(|| node.get("original_height")).and_then(|n| n.as_u64());
        return Some((u.to_string(), w, h));
    }

    None
}

fn format_resolution_label(w: Option<u64>, h: Option<u64>, is_video: bool) -> String {
    match (w, h) {
        (Some(ww), Some(hh)) if ww > 0 && hh > 0 => {
            if is_video {
                format!("{ww}×{hh} • Video Nativo")
            } else {
                format!("{ww}×{hh} • Imagen Original")
            }
        }
        _ => {
            if is_video {
                "Original MP4".to_string()
            } else {
                "Original HD".to_string()
            }
        }
    }
}

fn is_v1_video_node(node: &Value) -> bool {
    if node.get("media_type").and_then(|v| v.as_u64()) == Some(2) {
        return true;
    }
    node.get("video_versions")
        .and_then(|v| v.as_array())
        .map(|arr| !arr.is_empty())
        .unwrap_or(false)
}

fn is_reel_node(node: &Value) -> bool {
    node.get("product_type")
        .and_then(|v| v.as_str())
        .map(|s| s.eq_ignore_ascii_case("clips"))
        .unwrap_or(false)
}

/// Parsea un ítem de la API v1 / Polaris GraphQL de Instagram en 1 o más `InstagramMediaItem`
/// expandiendo automáticamente carruseles (`carousel_media`) con máxima resolución nativa.
fn extract_v1_media_items(
    item: &Value,
    prefix: &str,
    start_idx: usize,
) -> Vec<InstagramMediaItem> {
    let mut out = Vec::new();
    let base_caption = item
        .pointer("/caption/text")
        .and_then(|v| v.as_str())
        .map(|s| decode_html_entities(s).chars().take(100).collect::<String>())
        .filter(|s| !s.is_empty());

    // Si es carrusel, extraer cada foto/video interno en resolución nativa
    if let Some(carousel) = item.get("carousel_media").and_then(|v| v.as_array()) {
        for (sub_i, sub) in carousel.iter().enumerate() {
            let is_vid = is_v1_video_node(sub);
            let thumb = pick_best_image_candidate(sub).map(|(u, _, _)| u);
            let media_pick = if is_vid {
                pick_best_video_version(sub)
            } else {
                pick_best_image_candidate(sub)
            };
            if let Some((media_url, w, h)) = media_pick {
                let id = sub
                    .get("id")
                    .or_else(|| sub.get("pk"))
                    .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string())));
                let label = format_resolution_label(w, h, is_vid);
                let title = base_caption
                    .clone()
                    .map(|c| format!("{c} ({}/{})", sub_i + 1, carousel.len()))
                    .unwrap_or_else(|| format!("{prefix} #{start_idx} ({}/{})", sub_i + 1, carousel.len()));
                out.push(InstagramMediaItem {
                    id,
                    index: Some(start_idx),
                    media_type: if is_vid { "video".into() } else { "image".into() },
                    url: media_url,
                    thumbnail: thumb,
                    title: Some(title),
                    label: Some(label),
                    width: w,
                    height: h,
                });
            }
        }
        return out;
    }

    let is_vid = is_v1_video_node(item);
    let thumb = pick_best_image_candidate(item).map(|(u, _, _)| u);
    let media_pick = if is_vid {
        pick_best_video_version(item)
    } else {
        pick_best_image_candidate(item)
    };
    if let Some((media_url, w, h)) = media_pick {
        let id = item
            .get("id")
            .or_else(|| item.get("pk"))
            .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string())));
        let label = format_resolution_label(w, h, is_vid);
        out.push(InstagramMediaItem {
            id,
            index: Some(start_idx),
            media_type: if is_vid { "video".into() } else { "image".into() },
            url: media_url,
            thumbnail: thumb,
            title: Some(base_caption.unwrap_or_else(|| format!("{prefix} #{start_idx}"))),
            label: Some(label),
            width: w,
            height: h,
        });
    }
    out
}

struct IgProfileMeta {
    full_name: String,
    bio: String,
    followers: String,
    following: String,
    posts_count: String,
    is_private: bool,
    is_verified: bool,
    profile_pic_hd: String,
}

async fn gql_fetch_profile_info(
    client: &Client,
    user_id: &str,
    username: &str,
    sid: &str,
    tokens: &IgWebTokens,
    doc_id: &str,
) -> Option<IgProfileMeta> {
    let vars = json!({
        "id": user_id,
        "enable_integrity_filters": true,
        "__relay_internal__pv__PolarisCannesGuardianExperienceEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisCASB976ProfileEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisLegalReportEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisProfileInformTreatmentBannerEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisProfileRingsGradientEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisRepostsConsumptionEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisShortDramaEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisWebSchoolsEnabledrelayprovider": false
    });
    let referer = format!("https://www.instagram.com/{username}/");
    let data = call_polaris_graphql(
        client,
        sid,
        tokens,
        "PolarisProfilePageContentQuery",
        doc_id,
        vars,
        &referer,
    )
    .await?;

    let u = data.pointer("/data/user")?;
    let full_name = decode_html_entities(
        u.get("full_name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(username),
    );
    let bio = decode_html_entities(u.get("biography").and_then(|v| v.as_str()).unwrap_or(""));
    let followers = u
        .get("follower_count")
        .and_then(|v| v.as_u64())
        .map(|n| n.to_string())
        .unwrap_or_else(|| "0".to_string());
    let following = u
        .get("following_count")
        .and_then(|v| v.as_u64())
        .map(|n| n.to_string())
        .unwrap_or_else(|| "0".to_string());
    let posts_count = u
        .get("media_count")
        .and_then(|v| v.as_u64())
        .map(|n| n.to_string())
        .unwrap_or_else(|| "0".to_string());
    let is_private = u.get("is_private").and_then(|v| v.as_bool()).unwrap_or(false);
    let is_verified = u.get("is_verified").and_then(|v| v.as_bool()).unwrap_or(false);
    let profile_pic_hd = u
        .pointer("/hd_profile_pic_url_info/url")
        .or_else(|| u.get("profile_pic_url_hd"))
        .or_else(|| u.get("profile_pic_url"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    Some(IgProfileMeta {
        full_name,
        bio,
        followers,
        following,
        posts_count,
        is_private,
        is_verified,
        profile_pic_hd,
    })
}

async fn gql_fetch_profile_posts(
    client: &Client,
    username: &str,
    sid: &str,
    tokens: &IgWebTokens,
    doc_id: &str,
) -> (Vec<InstagramMediaItem>, Vec<InstagramMediaItem>, HashMap<String, InstagramMediaItem>) {
    let vars = json!({
        "username": username,
        "data": {
            "count": 24,
            "include_reel_media_seen_timestamp": true,
            "include_relationship_info": true,
            "latest_besties_reel_media": true,
            "latest_reel_media": true
        },
        "__relay_internal__pv__PolarisLinksInMediaEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisMultiCaptionCarouselEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisProductTagIndicatorEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisReelsRecoDebugOverlayEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisSEOIsCrawlerrelayprovider": false,
        "__relay_internal__pv__PolarisShortDramaEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisThreadsStyleCommentsEnabledrelayprovider": false
    });
    let referer = format!("https://www.instagram.com/{username}/");
    let Some(data) = call_polaris_graphql(
        client,
        sid,
        tokens,
        "PolarisProfilePostsQuery",
        doc_id,
        vars,
        &referer,
    )
    .await
    else {
        return (Vec::new(), Vec::new(), HashMap::new());
    };

    let mut posts = Vec::new();
    let mut inline_reels = Vec::new();
    let mut by_code_or_pk: HashMap<String, InstagramMediaItem> = HashMap::new();

    if let Some(edges) = data
        .pointer("/data/xdt_api__v1__feed__user_timeline_graphql_connection/edges")
        .and_then(|v| v.as_array())
    {
        let mut post_num = 0usize;
        let mut reel_num = 0usize;
        for edge in edges {
            let Some(node) = edge.get("node") else {
                continue;
            };
            if is_reel_node(node) {
                reel_num += 1;
                let extracted = extract_v1_media_items(node, &format!("Reel de @{username}"), reel_num);
                if let Some(first) = extracted.first() {
                    if let Some(code) = node.get("code").and_then(|v| v.as_str()) {
                        by_code_or_pk.insert(code.to_string(), first.clone());
                    }
                    if let Some(pk) = node
                        .get("pk")
                        .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string())))
                    {
                        by_code_or_pk.insert(pk, first.clone());
                    }
                }
                inline_reels.extend(extracted);
            } else {
                post_num += 1;
                let extracted = extract_v1_media_items(node, &format!("Post de @{username}"), post_num);
                posts.extend(extracted);
            }
        }
    }

    (posts, inline_reels, by_code_or_pk)
}

async fn gql_fetch_profile_reels(
    client: &Client,
    user_id: &str,
    username: &str,
    sid: &str,
    tokens: &IgWebTokens,
    doc_id: &str,
) -> Vec<(Option<String>, Option<String>, InstagramMediaItem)> {
    let vars = json!({
        "user_id": user_id,
        "data": {
            "include_feed_video": true,
            "page_size": 24,
            "target_user_id": user_id
        },
        "__relay_internal__pv__PolarisProductTagIndicatorEnabledrelayprovider": false,
        "__relay_internal__pv__PolarisShortDramaEnabledrelayprovider": false
    });
    let referer = format!("https://www.instagram.com/{username}/reels/");
    let Some(data) = call_polaris_graphql(
        client,
        sid,
        tokens,
        "PolarisProfileReelsTabContentQuery",
        doc_id,
        vars,
        &referer,
    )
    .await
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    if let Some(edges) = data
        .pointer("/data/fetch__XDTUserDict/clips_connection/edges")
        .and_then(|v| v.as_array())
    {
        for (i, edge) in edges.iter().enumerate() {
            let Some(media) = edge.pointer("/node/media") else {
                continue;
            };
            let code = media.get("code").and_then(|v| v.as_str()).map(|s| s.to_string());
            let pk = media
                .get("pk")
                .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string())));

            // Si trae video_versions directo úsalo; si solo trae code + image_versions2, enlaza el Reel para descarga original
            if let Some(mut direct_item) = extract_v1_media_items(media, &format!("Reel de @{username}"), i + 1).into_iter().next() {
                if !is_instagram_direct_cdn(&direct_item.url) || direct_item.media_type != "video" {
                    if let Some(ref c) = code {
                        let w = media.get("original_width").and_then(|v| v.as_u64());
                        let h = media.get("original_height").and_then(|v| v.as_u64());
                        direct_item.media_type = "video".to_string();
                        direct_item.url = format!("https://www.instagram.com/reel/{c}/");
                        direct_item.label = Some(format_resolution_label(w, h, true));
                        direct_item.width = w;
                        direct_item.height = h;
                    }
                }
                out.push((code, pk, direct_item));
            } else if let Some(ref c) = code {
                let thumb = pick_best_image_candidate(media).map(|(u, _, _)| u);
                let w = media.get("original_width").and_then(|v| v.as_u64());
                let h = media.get("original_height").and_then(|v| v.as_u64());
                out.push((
                    code.clone(),
                    pk.clone(),
                    InstagramMediaItem {
                        id: pk.or_else(|| Some(c.clone())),
                        index: Some(i + 1),
                        media_type: "video".to_string(),
                        url: format!("https://www.instagram.com/reel/{c}/"),
                        thumbnail: thumb,
                        title: Some(format!("Reel #{} de @{username}", i + 1)),
                        label: Some(format_resolution_label(w, h, true)),
                        width: w,
                        height: h,
                    },
                ));
            }
        }
    }
    out
}

async fn gql_fetch_stories_or_highlight(
    client: &Client,
    reel_id: &str,
    is_highlight: bool,
    sid: &str,
    tokens: &IgWebTokens,
    doc_id: &str,
    label_prefix: &str,
) -> Vec<InstagramMediaItem> {
    let vars = json!({
        "reel_ids_arr": [reel_id],
        "is_highlight": is_highlight,
        "__relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider": false
    });
    let Some(data) = call_polaris_graphql(
        client,
        sid,
        tokens,
        "PolarisStoriesV3ReelPageStandaloneQuery",
        doc_id,
        vars,
        "https://www.instagram.com/",
    )
    .await
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    if let Some(items) = data
        .pointer("/data/xdt_api__v1__feed__reels_media/reels_media/0/items")
        .and_then(|v| v.as_array())
    {
        for (i, item) in items.iter().enumerate() {
            out.extend(extract_v1_media_items(item, label_prefix, i + 1));
        }
    }
    out
}

async fn gql_fetch_highlights_tray(
    client: &Client,
    user_id: &str,
    username: &str,
    sid: &str,
    tokens: &IgWebTokens,
    doc_id: &str,
) -> Vec<InstagramHighlight> {
    let vars = json!({
        "user_id": user_id
    });
    let referer = format!("https://www.instagram.com/{username}/");
    let Some(data) = call_polaris_graphql(
        client,
        sid,
        tokens,
        "PolarisProfileStoryHighlightsTrayContentQuery",
        doc_id,
        vars,
        &referer,
    )
    .await
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    if let Some(edges) = data.pointer("/data/highlights/edges").and_then(|v| v.as_array()) {
        for edge in edges {
            let Some(h) = edge.get("node") else {
                continue;
            };
            let Some(id) = h.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) else {
                continue;
            };
            let title = decode_html_entities(
                h.get("title")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Destacada"),
            );
            let cover = h
                .pointer("/cover_media/cropped_image_version/url")
                .or_else(|| h.pointer("/cover_media/full_image_version/url"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let media_count = h.get("media_count").and_then(|v| v.as_u64()).unwrap_or(0);
            out.push(InstagramHighlight {
                id: id.to_string(),
                title,
                cover,
                media_count,
            });
        }
    }
    out
}

/// Carga bajo demanda todos los videos e imágenes originales de una Historia Destacada específica.
pub async fn get_highlight_items(
    client: &Client,
    highlight_id: &str,
    session_id: Option<&str>,
) -> Result<Value, String> {
    let sid = session_id
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Necesitas conectar tu cookie sessionid para acceder a Historias Destacadas.".to_string())?;

    let clean_id = highlight_id.trim();
    if !clean_id.starts_with("highlight:") || !clean_id[10..].chars().all(|c| c.is_ascii_digit()) {
        return Err("ID de historia destacada inválido.".to_string());
    }

    let tokens = ensure_web_tokens(client, sid)
        .await
        .ok_or_else(|| "No se pudo validar tu sesión de Instagram. Renueva tu cookie sessionid.".to_string())?;
    let doc_id = polaris_cache()
        .read()
        .map(|g| g.doc_ids.stories_standalone.clone())
        .unwrap_or_else(|_| IgRelayDocIds::default().stories_standalone);

    let items = gql_fetch_stories_or_highlight(
        client,
        clean_id,
        true,
        sid,
        &tokens,
        &doc_id,
        "Destacada",
    )
    .await;

    if items.is_empty() {
        return Err("No se encontraron elementos en esta historia destacada (verifica si tu cookie sessionid expiró).".to_string());
    }

    Ok(json!({
        "success": true,
        "highlightId": clean_id,
        "count": items.len(),
        "items": items
    }))
}

pub async fn get_instagram_info(
    client: &Client,
    bins: &BinaryPaths,
    url: &str,
    session_id: Option<&str>,
) -> Result<Value, String> {
    // 1. Si es perfil (@usuario, instagram.com/usuario/, instagram.com/stories/usuario/, instagram.com/usuario/reels/)
    if let Some(username) = detect_profile_username(url) {
        let mut user_id = String::new();
        let mut profile_pic_hd = String::new();
        let mut full_name = username.clone();
        let mut bio = String::new();
        let mut followers = "0".to_string();
        let mut following = "0".to_string();
        let mut posts_count = "0".to_string();
        let mut is_private = false;
        let mut is_verified = false;
        let mut posts: Vec<InstagramMediaItem> = Vec::new();
        let mut reels: Vec<InstagramMediaItem> = Vec::new();
        let mut stories: Vec<InstagramMediaItem> = Vec::new();
        let mut highlights: Vec<InstagramHighlight> = Vec::new();
        let mut gql_authenticated = false;

        let active_sid = session_id.map(|s| s.trim()).filter(|s| !s.is_empty());
        let profile_url = format!("https://www.instagram.com/{username}/");

        // Paso A: 1 sola petición HTML al perfil para extraer user_id (profile_id) + tokens CSRF/LSD/DTSG en vivo
        let mut page_req = client
            .get(&profile_url)
            .header("User-Agent", IG_UA)
            .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
            .header("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
            .header("Sec-Fetch-Dest", "document")
            .header("Sec-Fetch-Mode", "navigate")
            .header("Sec-Fetch-Site", "none")
            .header("Sec-Fetch-User", "?1")
            .timeout(Duration::from_secs(10));
        if let Some(sid) = active_sid {
            page_req = page_req.header("Cookie", build_ig_cookie_header(sid, None));
        }

        let mut page_html = String::new();
        let mut web_tokens: Option<IgWebTokens> = None;
        if let Ok(resp) = page_req.send().await {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    if let Some(uid) = extract_profile_id_from_html(&html) {
                        user_id = uid;
                    }
                    if let Some(sid) = active_sid {
                        if let Some(toks) = extract_tokens_from_html(&html, sid) {
                            if let Ok(mut guard) = polaris_cache().write() {
                                guard.tokens = Some(toks.clone());
                            }
                            web_tokens = Some(toks);
                        }
                    }
                    page_html = html;
                }
            }
        }

        // Paso B: Con sesión activa + user_id + tokens Polaris, ejecutar las 5 consultas GraphQL EN PARALELO (~0.8s total)
        if let (Some(sid), false, Some(tokens)) = (active_sid, user_id.is_empty(), web_tokens) {
            let mut doc_ids = polaris_cache()
                .read()
                .map(|g| g.doc_ids.clone())
                .unwrap_or_default();

            for attempt in 0..2 {
                let story_prefix = format!("Historia de @{username}");
                let (meta_opt, (fetched_posts, inline_reels, posts_map), raw_reels, fetched_stories, fetched_highlights) = tokio::join!(
                    gql_fetch_profile_info(client, &user_id, &username, sid, &tokens, &doc_ids.profile_info),
                    gql_fetch_profile_posts(client, &username, sid, &tokens, &doc_ids.profile_posts),
                    gql_fetch_profile_reels(client, &user_id, &username, sid, &tokens, &doc_ids.profile_reels),
                    gql_fetch_stories_or_highlight(client, &user_id, false, sid, &tokens, &doc_ids.stories_standalone, &story_prefix),
                    gql_fetch_highlights_tray(client, &user_id, &username, sid, &tokens, &doc_ids.highlights_tray),
                );

                let got_data = meta_opt.is_some()
                    || !fetched_posts.is_empty()
                    || !raw_reels.is_empty()
                    || !fetched_stories.is_empty()
                    || !fetched_highlights.is_empty();

                if got_data {
                    gql_authenticated = true;
                    if let Some(m) = meta_opt {
                        full_name = m.full_name;
                        bio = m.bio;
                        followers = m.followers;
                        following = m.following;
                        posts_count = m.posts_count;
                        is_private = m.is_private;
                        is_verified = m.is_verified;
                        if !m.profile_pic_hd.is_empty() {
                            profile_pic_hd = m.profile_pic_hd;
                        }
                    }
                    posts = fetched_posts;
                    if !raw_reels.is_empty() {
                        reels = raw_reels
                            .into_iter()
                            .map(|(code, pk, fallback_item)| {
                                // Si el Reel ya vino con URL MP4 CDN directa en Posts, reutilizarla para descarga instantánea sin yt-dlp
                                if let Some(c) = code.as_deref() {
                                    if let Some(direct) = posts_map.get(c) {
                                        return direct.clone();
                                    }
                                }
                                if let Some(p) = pk.as_deref() {
                                    if let Some(direct) = posts_map.get(p) {
                                        return direct.clone();
                                    }
                                }
                                fallback_item
                            })
                            .collect();
                    } else {
                        reels = inline_reels;
                    }
                    stories = fetched_stories;
                    highlights = fetched_highlights;
                    break;
                }

                // Si el primer intento falló por rotación de doc_id de Meta, extraer doc_ids en vivo del bundle y reintentar 1 vez
                if attempt == 0 && !page_html.is_empty() {
                    doc_ids = refresh_doc_ids_from_html(client, &page_html).await;
                }
            }
        }

        // Paso C: Fallback HTML crawler público si faltan foto/bio básicos (perfiles sin sesión o cookie expirada)
        if profile_pic_hd.is_empty() {
            if let Ok(resp) = client
                .get(&profile_url)
                .header("User-Agent", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)")
                .timeout(Duration::from_secs(4))
                .send()
                .await
            {
                if let Ok(html) = resp.text().await {
                    let og_img = Regex::new(r#"(?i)<meta property=["']og:image["'] content=["']([^"']+)["']"#).unwrap();
                    if let Some(c) = og_img.captures(&html) {
                        profile_pic_hd = decode_html_entities(&c[1]).replace("&amp;", "&");
                    }
                    let og_desc = Regex::new(r#"(?i)<meta property=["']og:description["'] content=["']([^"']+)["']"#).unwrap();
                    if let Some(c) = og_desc.captures(&html) {
                        bio = decode_html_entities(&c[1]);
                    }
                }
            }
        }

        return Ok(json!({
            "platform": "instagram",
            "type": "profile",
            "username": username,
            "fullName": full_name,
            "bio": bio,
            "followers": followers,
            "following": following,
            "postsCount": posts_count,
            "isPrivate": is_private,
            "isVerified": is_verified,
            "profilePicHd": profile_pic_hd,
            "thumbnail": profile_pic_hd,
            "posts": posts,
            "reels": reels,
            "stories": stories,
            "highlights": highlights,
            "url": profile_url,
            "authStatus": {
                "hasSession": active_sid.is_some(),
                "storiesUnlocked": gql_authenticated,
                "highlightsUnlocked": gql_authenticated
            }
        }));
    }

    // 2. Ruta rápida en Rust nativo para Reels/Posts individuales vía embed público (~0.5s)
    if let Ok(code_re) = Regex::new(r"(?i)/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)") {
        if let Some(caps) = code_re.captures(url) {
            let shortcode = &caps[1];
            let embed_url = format!("https://www.instagram.com/p/{shortcode}/embed/captioned/");
            if let Ok(resp) = client
                .get(&embed_url)
                .header("User-Agent", IG_UA)
                .timeout(Duration::from_secs(4))
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(html) = resp.text().await {
                        let img_re = Regex::new(r#"(?i)<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']"#).unwrap();
                        let user_re = Regex::new(r#"(?i)class=["']UsernameText["'][^>]*>([^<]+)<"#).unwrap();
                        let cap_re = Regex::new(r#"(?i)class=["']Caption["'][^>]*>(.*?)</div>"#).unwrap();
                        if let Some(img_c) = img_re.captures(&html) {
                            let thumb = decode_html_entities(&img_c[1]).replace("&amp;", "&");
                            let username = user_re
                                .captures(&html)
                                .map(|c| decode_html_entities(&c[1]))
                                .unwrap_or_default();
                            let raw_cap = cap_re
                                .captures(&html)
                                .map(|c| Regex::new(r"<[^>]+>").unwrap().replace_all(&c[1], " ").to_string())
                                .unwrap_or_default();
                            let title = {
                                let clean = decode_html_entities(&raw_cap).split_whitespace().collect::<Vec<_>>().join(" ");
                                if clean.is_empty() {
                                    format!("Instagram Reel/Post ({shortcode})")
                                } else {
                                    clean
                                }
                            };
                            let item = InstagramMediaItem {
                                id: Some(shortcode.to_string()),
                                index: Some(1),
                                media_type: "video".to_string(),
                                url: url.to_string(),
                                thumbnail: Some(thumb.clone()),
                                title: Some(title.chars().take(120).collect()),
                                label: Some("Resolución Original".to_string()),
                                width: None,
                                height: None,
                            };
                            return Ok(json!({
                                "platform": "instagram",
                                "type": "reel",
                                "title": title.chars().take(160).collect::<String>(),
                                "username": username,
                                "thumbnail": thumb,
                                "media": [item],
                                "url": url
                            }));
                        }
                    }
                }
            }
        }
    }

    // 3. Respaldo para Reels / Posts vía yt-dlp (-4 IPv4 forzado)
    let info = inspect_ytdlp_json(bins, url, &[], 35).await?;
    let media_url = info
        .get("url")
        .and_then(|v| v.as_str())
        .unwrap_or(url)
        .to_string();
    let thumb = info
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let title = decode_html_entities(
        info.get("description")
            .or_else(|| info.get("title"))
            .and_then(|v| v.as_str())
            .unwrap_or("Contenido de Instagram"),
    );
    let w = info.get("width").and_then(|v| v.as_u64());
    let h = info.get("height").and_then(|v| v.as_u64());
    let item = InstagramMediaItem {
        id: info.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()),
        index: Some(1),
        media_type: "video".to_string(),
        url: media_url,
        thumbnail: Some(thumb.clone()),
        title: Some(title.chars().take(120).collect()),
        label: Some(format_resolution_label(w, h, true)),
        width: w,
        height: h,
    };

    Ok(json!({
        "platform": "instagram",
        "type": "reel",
        "title": title.chars().take(160).collect::<String>(),
        "username": info.get("uploader").or_else(|| info.get("channel")).and_then(|v| v.as_str()).unwrap_or(""),
        "thumbnail": thumb,
        "media": [item],
        "url": url
    }))
}

fn is_instagram_direct_cdn(u: &str) -> bool {
    let low = u.to_lowercase();
    low.contains("cdninstagram")
        || low.contains("fbcdn.net")
        || low.contains("scontent")
        || low.contains("igcdn")
}

fn detect_native_media_ext(content_type: &str, bytes: &[u8], fallback_video: bool) -> &'static str {
    let ct = content_type.to_lowercase();
    if ct.contains("video") || (bytes.len() >= 12 && &bytes[4..8] == b"ftyp") {
        return "mp4";
    }
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) || ct.contains("png") {
        return "png";
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "webp";
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) || ct.contains("jpeg") || ct.contains("jpg") {
        return "jpg";
    }
    if fallback_video { "mp4" } else { "jpg" }
}

pub struct InstagramDownloadOpts {
    pub url: String,
    pub media_url: Option<String>,
    pub mode: String,
    pub title: String,
    pub media_list: Option<Vec<InstagramMediaItem>>,
    pub anti_ban_mode: String,
    pub output_dir: PathBuf,
}

pub async fn download_instagram(
    client: &Client,
    bins: &BinaryPaths,
    opts: InstagramDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let InstagramDownloadOpts {
        url,
        media_url,
        mode,
        title,
        media_list,
        anti_ban_mode,
        output_dir,
    } = opts;
    let _ = fs::create_dir_all(&output_dir);

    if mode == "carousel_all" {
        let items = media_list.unwrap_or_default();
        if items.is_empty() {
            return Err("No se recibieron elementos para empaquetar en ZIP.".to_string());
        }

        let clean_title = sanitize_filename(&title, "Instagram_Album", 60);
        let zip_path = output_dir.join(format!("{clean_title}_{}.zip", Utc::now().timestamp_millis()));
        let file = File::create(&zip_path).map_err(|e| format!("No se pudo crear ZIP: {e}"))?;
        let mut zip = ZipWriter::new(file);
        // CompressionMethod::Stored -> 0% recompresión, guarda cada MP4/JPG nativo bit-a-bit y 10x más rápido
        let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);

        let delay_ms = match anti_ban_mode.as_str() {
            "turbo" => 150,
            "medium" => 1100,
            _ => 2200,
        };

        let total = items.len();
        let mut saved_count = 0usize;
        for (idx, item) in items.iter().enumerate() {
            if *cancel_rx.borrow() {
                drop(zip);
                let _ = fs::remove_file(&zip_path);
                return Err("Descarga cancelada por el usuario.".to_string());
            }
            if idx > 0 {
                dm.update_job(job_id, |j| {
                    j.status = "waiting".to_string();
                    j.message = Some(format!(
                        "Pausa Anti-Ban antes del archivo {} de {total}...",
                        idx + 1
                    ));
                });
                sleep(Duration::from_millis(delay_ms)).await;
            }

            if let Ok(resp) = client
                .get(&item.url)
                .header("User-Agent", IG_UA)
                .header("Referer", "https://www.instagram.com/")
                .send()
                .await
            {
                if resp.status().is_success() {
                    let ct = resp
                        .headers()
                        .get("content-type")
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("")
                        .to_string();
                    let size_ok = resp
                        .content_length()
                        .map(|n| (n as usize) <= MAX_IG_MEDIA_BYTES)
                        .unwrap_or(true);
                    if size_ok {
                        if let Ok(bytes) = resp.bytes().await {
                            let is_vid = item.media_type == "video" || ct.to_lowercase().contains("video");
                            if bytes.len() <= MAX_IG_MEDIA_BYTES
                                && verify_safe_media_bytes(&bytes, !is_vid).is_ok()
                            {
                                let ext = detect_native_media_ext(&ct, &bytes, is_vid);
                                let entry_name = format!("item_{:02}.{ext}", idx + 1);
                                if zip.start_file(entry_name, options).is_ok() && zip.write_all(&bytes).is_ok() {
                                    saved_count += 1;
                                }
                            }
                        }
                    }
                }
            }

            let pct = (((idx + 1) as f64) / (total as f64)) * 95.0;
            dm.update_job(job_id, |j| {
                j.status = "downloading".to_string();
                j.percent = pct;
                j.message = Some(format!("Empaquetando sin compresión ({}/{total})...", idx + 1));
            });
        }

        zip.finish().map_err(|e| format!("Error cerrando ZIP: {e}"))?;
        if saved_count == 0 {
            let _ = fs::remove_file(&zip_path);
            return Err("No se pudo descargar ningún elemento del lote (enlaces CDN expirados o sesión requerida).".to_string());
        }
        return Ok(zip_path);
    }

    // Descarga directa SIN RECOMPRESIÓN desde CDN oficial de Instagram (streaming en vivo + cancelación instantánea)
    if let Some(direct) = media_url.as_deref().filter(|u| !u.is_empty() && is_instagram_direct_cdn(u)) {
        let staging = TempStagingDir::new(&dm.config.temp_dir, job_id);
        let staged_raw = staging.path.join("ig_native.bin");
        let mut rx_direct = cancel_rx.clone();
        match stream_direct_http_to_file(
            client,
            DirectStreamOpts {
                url: direct,
                user_agent: IG_UA,
                referer: Some("https://www.instagram.com/"),
                dest_path: &staged_raw,
                max_bytes: MAX_IG_MEDIA_BYTES,
                allow_image: true,
                label: "Instagram Nativo",
                max_percent: 98.0,
            },
            &dm,
            job_id,
            &mut rx_direct,
        )
        .await
        {
            Ok((ct, header_bytes)) => {
                let ext = detect_native_media_ext(
                    &ct,
                    &header_bytes,
                    ct.to_lowercase().contains("video"),
                );
                let clean = sanitize_filename(&title, "instagram_media", 80);
                let named = staging
                    .path
                    .join(format!("{clean}_{}.{ext}", Utc::now().timestamp_millis()));
                let src = if fs::rename(&staged_raw, &named).is_ok() {
                    named
                } else {
                    staged_raw
                };
                let final_out = move_file_to_dir(&src, &output_dir)?;
                remove_dir_with_retry(&staging.path).await;
                return Ok(final_out);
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

    let fallback_target = media_url
        .filter(|u| !u.trim().is_empty())
        .unwrap_or(url);

    run_ytdlp_download(
        bins,
        YtDlpDownloadOpts {
            url: fallback_target,
            mode: if mode == "audio" { "audio".into() } else { "video".into() },
            quality: "best".into(),
            audio_format: "mp3".into(),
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

pub fn save_cookie_session_value(config: &AppConfigState, raw_cookie: &str, manual_user: Option<&str>) -> Result<InstagramSession, String> {
    let mut clean = raw_cookie.trim().to_string();
    let re = Regex::new(r"sessionid=([^;]+)").unwrap();
    if let Some(c) = re.captures(&clean) {
        clean = c[1].to_string();
    }
    if clean.len() < 8 {
        return Err("La cookie sessionid no tiene un formato válido.".to_string());
    }
    let ds_user_id = clean
        .split("%3A")
        .next()
        .or_else(|| clean.split(':').next())
        .unwrap_or("")
        .to_string();
    let username = manual_user
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if ds_user_id.len() >= 4 {
                format!("ig_user_{}", &ds_user_id[ds_user_id.len() - 4..])
            } else {
                "Mi_Cuenta_Instagram".to_string()
            }
        });

    let sess = InstagramSession {
        active: true,
        session_id: Some(clean),
        ds_user_id: Some(ds_user_id),
        username: Some(username.clone()),
        full_name: Some(username),
        profile_pic: None,
        login_method: Some("cookie".to_string()),
    };
    save_ig_session(config, &sess)?;
    if let Ok(mut guard) = polaris_cache().write() {
        guard.tokens = None;
    }
    Ok(sess)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pick_highest_native_resolution_media() {
        let vid_node = json!({
            "video_versions": [
                { "url": "https://scontent.cdninstagram.com/low.mp4", "width": 480, "height": 854 },
                { "url": "https://scontent.cdninstagram.com/native_1080.mp4", "width": 1080, "height": 1920 },
                { "url": "https://scontent.cdninstagram.com/mid.mp4", "width": 720, "height": 1280 }
            ]
        });
        let (u, w, h) = pick_best_video_version(&vid_node).unwrap();
        assert_eq!(u, "https://scontent.cdninstagram.com/native_1080.mp4");
        assert_eq!((w, h), (Some(1080), Some(1920)));

        let img_node = json!({
            "image_versions2": {
                "candidates": [
                    { "url": "https://scontent.cdninstagram.com/thumb.jpg", "width": 640, "height": 800 },
                    { "url": "https://scontent.cdninstagram.com/native_1440.jpg", "width": 1440, "height": 1800 }
                ]
            }
        });
        let (iu, iw, ih) = pick_best_image_candidate(&img_node).unwrap();
        assert_eq!(iu, "https://scontent.cdninstagram.com/native_1440.jpg");
        assert_eq!((iw, ih), (Some(1440), Some(1800)));
    }

    #[test]
    fn test_extract_polaris_tokens_and_cookie_header() {
        let sample_html = r#"{"csrf_token":"abc123csrf","profile_id":"25025320"}["LSD",[],{"token":"lsdXYZ"}]{"DTSGInitialData",[],{"token":"dtsg999"}}"#;
        assert_eq!(extract_profile_id_from_html(sample_html).as_deref(), Some("25025320"));
        let toks = extract_tokens_from_html(sample_html, "123456789%3Aabcdef%3A1").unwrap();
        assert_eq!(toks.csrf, "abc123csrf");
        assert_eq!(toks.lsd, "lsdXYZ");
        let hdr = build_ig_cookie_header("123456789%3Aabcdef%3A1", Some("abc123csrf"));
        assert!(hdr.contains("csrftoken=abc123csrf"));
        assert!(hdr.contains("ds_user_id=123456789"));
        assert!(hdr.contains("sessionid=123456789%3Aabcdef%3A1"));
    }

    #[test]
    fn test_extract_v1_photo_with_null_video_versions_and_carousel() {
        let photo_node = json!({
            "pk": "111",
            "media_type": 1,
            "product_type": "feed",
            "video_versions": null,
            "image_versions2": {
                "candidates": [
                    { "url": "https://scontent.cdninstagram.com/small.jpg", "width": 640, "height": 800 },
                    { "url": "https://scontent.cdninstagram.com/native.jpg", "width": 1440, "height": 1800 }
                ]
            }
        });
        assert!(!is_v1_video_node(&photo_node));
        assert!(!is_reel_node(&photo_node));
        let extracted = extract_v1_media_items(&photo_node, "Post", 1);
        assert_eq!(extracted.len(), 1);
        assert_eq!(extracted[0].media_type, "image");
        assert_eq!(extracted[0].url, "https://scontent.cdninstagram.com/native.jpg");

        let carousel_node = json!({
            "pk": "222",
            "media_type": 8,
            "product_type": "carousel_container",
            "video_versions": null,
            "carousel_media": [
                {
                    "pk": "222_1",
                    "media_type": 1,
                    "video_versions": null,
                    "image_versions2": { "candidates": [{ "url": "https://scontent.cdninstagram.com/c1.jpg", "width": 1080, "height": 1350 }] }
                },
                {
                    "pk": "222_2",
                    "media_type": 2,
                    "video_versions": [{ "url": "https://scontent.cdninstagram.com/c2.mp4", "width": 1080, "height": 1920 }],
                    "image_versions2": { "candidates": [{ "url": "https://scontent.cdninstagram.com/c2_thumb.jpg", "width": 1080, "height": 1920 }] }
                }
            ]
        });
        assert!(!is_reel_node(&carousel_node));
        let c_items = extract_v1_media_items(&carousel_node, "Post", 2);
        assert_eq!(c_items.len(), 2);
        assert_eq!(c_items[0].media_type, "image");
        assert_eq!(c_items[0].url, "https://scontent.cdninstagram.com/c1.jpg");
        assert_eq!(c_items[1].media_type, "video");
        assert_eq!(c_items[1].url, "https://scontent.cdninstagram.com/c2.mp4");

        let reel_node = json!({ "pk": "333", "media_type": 2, "product_type": "clips" });
        assert!(is_reel_node(&reel_node));
        assert!(is_v1_video_node(&reel_node));
    }

    #[tokio::test]
    #[ignore]
    async fn test_live_instagram_profile_polaris() {
        let sess_path = PathBuf::from("../data/instagram_session.json");
        let raw = fs::read_to_string(&sess_path).expect("local instagram_session.json required for live test");
        let sess: InstagramSession = serde_json::from_str(&raw).expect("valid session json");
        let sid = sess.session_id.as_deref().expect("session_id present");

        let client = crate::security::build_safe_http_client();
        let cfg = AppConfigState::load();
        let bins = cfg.binary_paths();
        let res = get_instagram_info(&client, &bins, "https://www.instagram.com/instagram/", Some(sid))
            .await
            .expect("get_instagram_info should succeed");

        let posts_arr = res["posts"].as_array().cloned().unwrap_or_default();
        let reels_arr = res["reels"].as_array().cloned().unwrap_or_default();
        let posts_images = posts_arr.iter().filter(|p| p["type"].as_str() == Some("image")).count();
        let posts_videos = posts_arr.iter().filter(|p| p["type"].as_str() == Some("video")).count();
        let stories = res["stories"].as_array().map(|a| a.len()).unwrap_or(0);
        let highlights = res["highlights"].as_array().map(|a| a.len()).unwrap_or(0);
        let followers = res["followers"].as_str().unwrap_or("0");
        let posts_count = res["postsCount"].as_str().unwrap_or("0");
        let unlocked = res["authStatus"]["storiesUnlocked"].as_bool().unwrap_or(false);
        println!(
            "LIVE_RUST_IG_OK: followers={followers} postsCount={posts_count} posts={} (img={posts_images}, vid={posts_videos}) reels={} stories={stories} highlights={highlights} unlocked={unlocked}",
            posts_arr.len(),
            reels_arr.len()
        );
        assert!(unlocked, "Polaris GraphQL auth must be unlocked");
        assert!(posts_images > 0, "Expected photo posts > 0 in Publicaciones");
        assert!(!reels_arr.is_empty(), "Expected reels > 0");
        assert!(highlights > 0, "Expected highlights > 0");

        if let Some(hl_id) = res["highlights"][0]["id"].as_str() {
            let hl_res = get_highlight_items(&client, hl_id, Some(sid))
                .await
                .expect("get_highlight_items should succeed");
            let hl_items = hl_res["items"].as_array().cloned().unwrap_or_default();
            let hl_imgs = hl_items.iter().filter(|i| i["type"].as_str() == Some("image")).count();
            let hl_vids = hl_items.iter().filter(|i| i["type"].as_str() == Some("video")).count();
            println!("LIVE_RUST_HIGHLIGHT_OK: id={hl_id} total={} (img={hl_imgs}, vid={hl_vids})", hl_items.len());
            assert!(!hl_items.is_empty(), "Expected highlight items > 0");
        }
    }
}
