use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Instant;

use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::watch;
use tokio::time::{timeout, Duration};

use crate::config::BinaryPaths;
use crate::download_manager::DownloadManager;
use crate::models::QualityOption;
use crate::security::verify_safe_media_bytes;
use crate::utils::{build_quality_tiers, decode_html_entities, format_duration};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn configure_hidden_command(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Termina un proceso hijo y todo su árbol de procesos en Windows (evita dejar ffmpeg.exe huérfano).
pub async fn kill_child_tree(child: &mut tokio::process::Child) {
    #[cfg(target_os = "windows")]
    {
        if let Some(pid) = child.id() {
            let mut tk = Command::new("taskkill");
            configure_hidden_command(&mut tk);
            let _ = tk
                .args(["/F", "/T", "/PID", &pid.to_string()])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .await;
        }
    }
    let _ = child.kill().await;
}

pub async fn inspect_ytdlp_json(
    bins: &BinaryPaths,
    url: &str,
    extra_args: &[&str],
    timeout_secs: u64,
) -> Result<Value, String> {
    let mut cmd = Command::new(&bins.yt_dlp_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args([
        "--ignore-config",
        "-4",
        "--socket-timeout",
        "10",
        "--extractor-retries",
        "1",
        "--no-check-formats",
        "--dump-single-json",
        "--no-playlist",
        "--no-warnings",
        "--no-exec",
    ]);
    if let Some(ref deno_path) = bins.deno_cmd {
        cmd.args(["--js-runtimes", &format!("deno:{deno_path}")]);
    }
    cmd.args(extra_args);
    cmd.args(["--", url]);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let output = timeout(Duration::from_secs(timeout_secs), cmd.output())
        .await
        .map_err(|_| "Tiempo de espera agotado consultando yt-dlp.".to_string())?
        .map_err(|e| format!("Fallo al ejecutar yt-dlp: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let lines: Vec<String> = stderr.lines().map(|l| l.to_string()).collect();
        return Err(format_ytdlp_error(output.status.code(), &lines, true));
    }

    serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Fallo al parsear metadatos JSON: {e}"))
}

pub fn extract_heights(info: &Value) -> Vec<u32> {
    let mut set = BTreeSet::new();
    if let Some(formats) = info.get("formats").and_then(|v| v.as_array()) {
        for f in formats {
            let vcodec = f.get("vcodec").and_then(|v| v.as_str()).unwrap_or("none");
            if vcodec != "none" {
                if let Some(h) = f.get("height").and_then(|v| v.as_u64()) {
                    set.insert(h as u32);
                }
            }
        }
    }
    if let Some(h) = info.get("height").and_then(|v| v.as_u64()) {
        set.insert(h as u32);
    }
    set.into_iter().collect()
}

pub fn best_youtube_thumbnail(info: &Value) -> String {
    if let Some(thumbs) = info.get("thumbnails").and_then(|v| v.as_array()) {
        let mut best_url = None;
        let mut best_area = 0u64;
        for t in thumbs {
            if let Some(url) = t.get("url").and_then(|v| v.as_str()) {
                let w = t.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
                let h = t.get("height").and_then(|v| v.as_u64()).unwrap_or(0);
                let area = w.saturating_mul(h);
                if area >= best_area {
                    best_area = area;
                    best_url = Some(url.to_string());
                }
            }
        }
        if let Some(u) = best_url {
            return u;
        }
    }
    if let Some(id) = info.get("id").and_then(|v| v.as_str()) {
        return format!("https://img.youtube.com/vi/{id}/maxresdefault.jpg");
    }
    info.get("thumbnail")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

pub fn extract_youtube_video_id(raw_url: &str) -> Option<String> {
    let parsed = url::Url::parse(raw_url.trim()).ok()?;
    let host = parsed.host_str()?.to_lowercase();

    if host == "youtu.be" {
        let seg = parsed.path_segments()?.find(|s| !s.is_empty())?;
        if seg.len() == 11 {
            return Some(seg.to_string());
        }
    }

    if host.contains("youtube.com") || host.contains("youtube-nocookie.com") {
        if let Some((_, v)) = parsed.query_pairs().find(|(k, _)| k == "v") {
            let trimmed = v.trim();
            if trimmed.len() == 11 {
                return Some(trimmed.to_string());
            }
        }
        let segs: Vec<&str> = parsed
            .path_segments()
            .map(|s| s.filter(|p| !p.is_empty()).collect())
            .unwrap_or_default();
        if segs.len() >= 2 && matches!(segs[0], "shorts" | "embed" | "live" | "v") && segs[1].len() == 11 {
            return Some(segs[1].to_string());
        }
    }
    None
}

fn build_youtube_qualities(heights: Vec<u32>) -> Vec<QualityOption> {
    let (qualities, _) = build_quality_tiers(&heights, 1080);
    qualities
}

fn parse_innertube_player_response(
    data: &Value,
    video_id: &str,
    original_url: &str,
) -> Option<Value> {
    let playability = data
        .pointer("/playabilityStatus/status")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !playability.eq_ignore_ascii_case("OK") {
        return None;
    }

    let details = data.get("videoDetails")?;
    let title = details
        .get("title")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())?;
    let uploader = details
        .get("author")
        .and_then(|v| v.as_str())
        .unwrap_or("YouTube");
    let duration = details
        .get("lengthSeconds")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);
    let view_count = details
        .get("viewCount")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok());

    let mut height_set = BTreeSet::new();
    for key in ["/streamingData/formats", "/streamingData/adaptiveFormats"] {
        if let Some(arr) = data.pointer(key).and_then(|v| v.as_array()) {
            for f in arr {
                if let Some(h) = f.get("height").and_then(|v| v.as_u64()) {
                    if h > 0 {
                        height_set.insert(h as u32);
                    }
                }
            }
        }
    }
    let heights: Vec<u32> = if height_set.is_empty() {
        vec![1080, 720, 480, 360]
    } else {
        height_set.into_iter().collect()
    };

    let thumb = details
        .pointer("/thumbnail/thumbnails")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.last())
        .and_then(|t| t.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"));

    Some(json!({
        "platform": "youtube",
        "id": video_id,
        "title": decode_html_entities(title),
        "thumbnail": thumb,
        "maxThumbnail": format!("https://img.youtube.com/vi/{video_id}/maxresdefault.jpg"),
        "uploader": decode_html_entities(uploader),
        "duration": duration,
        "durationFormatted": format_duration(duration),
        "viewCount": view_count,
        "url": original_url,
        "qualities": build_youtube_qualities(heights)
    }))
}

/// Consulta nativa ultra-rápida (~0.4–0.6s) vía YouTube InnerTube probando en cascada
/// `IOS` → `ANDROID` → `ANDROID_VR` sin cookies ni arrancar yt-dlp.exe.
async fn fetch_youtube_innertube_fast(
    client: &Client,
    video_id: &str,
    original_url: &str,
) -> Option<Value> {
    let clients: [(&str, Value); 3] = [
        (
            "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
            json!({
                "videoId": video_id,
                "context": {
                    "client": {
                        "clientName": "IOS",
                        "clientVersion": "20.10.4",
                        "deviceMake": "Apple",
                        "deviceModel": "iPhone16,2",
                        "osName": "iPhone",
                        "osVersion": "18.3.2.22D82",
                        "hl": "es"
                    }
                }
            }),
        ),
        (
            "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
            json!({
                "videoId": video_id,
                "context": {
                    "client": {
                        "clientName": "ANDROID",
                        "clientVersion": "20.10.38",
                        "androidSdkVersion": 34,
                        "hl": "es"
                    }
                }
            }),
        ),
        (
            "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
            json!({
                "videoId": video_id,
                "context": {
                    "client": {
                        "clientName": "ANDROID_VR",
                        "clientVersion": "1.56.21",
                        "deviceMake": "Oculus",
                        "deviceModel": "Quest 3",
                        "osName": "Android",
                        "osVersion": "12L",
                        "hl": "es"
                    }
                }
            }),
        ),
    ];

    for (user_agent, body) in clients {
        let Ok(resp) = client
            .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
            .header("User-Agent", user_agent)
            .timeout(Duration::from_secs(4))
            .json(&body)
            .send()
            .await
        else {
            continue;
        };

        if !resp.status().is_success() {
            continue;
        }

        let Ok(data) = resp.json::<Value>().await else {
            continue;
        };

        if let Some(parsed) = parse_innertube_player_response(&data, video_id, original_url) {
            return Some(parsed);
        }
    }

    None
}

pub async fn get_youtube_info(client: &Client, bins: &BinaryPaths, url: &str) -> Result<Value, String> {
    // 1. Ruta instantánea en Rust nativo (~0.35s sin arrancar yt-dlp.exe)
    if let Some(video_id) = extract_youtube_video_id(url) {
        if let Some(fast) = fetch_youtube_innertube_fast(client, &video_id, url).await {
            return Ok(fast);
        }
    }

    // 2. Respaldo vía yt-dlp (-4 IPv4 forzado)
    let info = inspect_ytdlp_json(bins, url, &[], 35).await?;
    let heights = extract_heights(&info);
    let duration = info.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
    Ok(json!({
        "platform": "youtube",
        "id": info.get("id").and_then(|v| v.as_str()).unwrap_or(""),
        "title": decode_html_entities(info.get("title").and_then(|v| v.as_str()).unwrap_or("Video de YouTube")),
        "thumbnail": info.get("thumbnail").and_then(|v| v.as_str()).unwrap_or(""),
        "maxThumbnail": best_youtube_thumbnail(&info),
        "uploader": decode_html_entities(
            info.get("uploader")
                .or_else(|| info.get("channel"))
                .and_then(|v| v.as_str())
                .unwrap_or("Desconocido")
        ),
        "duration": duration,
        "durationFormatted": format_duration(duration),
        "viewCount": info.get("view_count").and_then(|v| v.as_u64()),
        "url": info.get("webpage_url").and_then(|v| v.as_str()).unwrap_or(url),
        "qualities": build_youtube_qualities(heights)
    }))
}

pub struct YtDlpDownloadOpts {
    pub url: String,
    pub mode: String,
    pub quality: String,
    pub audio_format: String,
    pub output_dir: PathBuf,
    pub embed_thumbnail: bool,
    pub no_check_certs: bool,
    pub cookies_file: Option<PathBuf>,
}

pub fn is_partial_or_temp_artifact(path: &Path) -> bool {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if name.contains(".part-frag")
        || name.ends_with(".part")
        || name.ends_with(".ytdl")
        || name.ends_with(".temp")
        || name.ends_with(".tmp")
        || name.ends_with(".aria2")
    {
        return true;
    }
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .as_deref(),
        Some("part" | "ytdl" | "json" | "tmp" | "temp")
    )
}

/// Elimina un archivo con reintentos breves para tolerar liberacion de handles en Windows tras kill.
pub async fn remove_file_with_retry(path: &Path) {
    for _ in 0..8 {
        if !path.exists() {
            return;
        }
        if std::fs::remove_file(path).is_ok() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(60)).await;
    }
}

/// Elimina recursivamente un directorio temporal con reintentos breves en Windows.
pub async fn remove_dir_with_retry(path: &Path) {
    for _ in 0..8 {
        if !path.exists() {
            return;
        }
        if std::fs::remove_dir_all(path).is_ok() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(60)).await;
    }
}

/// Limpia carpetas `stage_*` huerfanas dejadas por cierres bruscos anteriores.
pub fn cleanup_stale_staging_dirs(temp_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(temp_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.starts_with("stage_") {
                    let _ = std::fs::remove_dir_all(&p);
                }
            }
        }
    }
}

/// Guarda temporal RAII que garantiza borrar la carpeta de staging aunque ocurra cancelacion o error.
pub struct TempStagingDir {
    pub path: PathBuf,
}

impl TempStagingDir {
    pub fn new(temp_root: &Path, job_id: &str) -> Self {
        let safe_id: String = job_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(48)
            .collect();
        let stamp = chrono::Utc::now().timestamp_millis();
        let path = temp_root.join(format!("stage_{safe_id}_{stamp}"));
        let _ = std::fs::create_dir_all(&path);
        Self { path }
    }
}

impl Drop for TempStagingDir {
    fn drop(&mut self) {
        if self.path.exists() {
            let _ = std::fs::remove_dir_all(&self.path);
        }
    }
}

/// Devuelve los argumentos de códec FFmpeg para máxima calidad de audio (CBR 320 kbps / Lossless).
pub fn ffmpeg_audio_codec_args(audio_format: &str) -> Vec<String> {
    match audio_format.trim().to_lowercase().as_str() {
        "flac" => vec!["-c:a".into(), "flac".into()],
        "wav" => vec!["-c:a".into(), "pcm_s16le".into()],
        "m4a" => vec![
            "-c:a".into(),
            "aac".into(),
            "-b:a".into(),
            "320k".into(),
            "-ar".into(),
            "48000".into(),
        ],
        _ => vec![
            "-c:a".into(),
            "libmp3lame".into(),
            "-b:a".into(),
            "320k".into(),
            "-ar".into(),
            "48000".into(),
        ],
    }
}

/// Agrega flags de yt-dlp para extraer siempre la pista de mayor calidad en 320 kbps CBR real (o lossless).
pub fn append_ytdlp_max_audio_args(args: &mut Vec<String>, audio_format: &str) {
    let fmt = match audio_format.trim().to_lowercase().as_str() {
        "flac" => "flac",
        "wav" => "wav",
        "m4a" => "m4a",
        _ => "mp3",
    };
    args.extend([
        "-f".into(),
        "bestaudio/best".into(),
        "-x".into(),
        "--audio-format".into(),
        fmt.into(),
    ]);
    match fmt {
        "mp3" => {
            args.extend([
                "--audio-quality".into(),
                "320K".into(),
                "--postprocessor-args".into(),
                "ExtractAudio+ffmpeg_o:-c:a libmp3lame -b:a 320k -ar 48000".into(),
            ]);
        }
        "m4a" => {
            args.extend([
                "--audio-quality".into(),
                "320K".into(),
                "--postprocessor-args".into(),
                "ExtractAudio+ffmpeg_o:-c:a aac -b:a 320k -ar 48000".into(),
            ]);
        }
        _ => {
            args.extend(["--audio-quality".into(), "0".into()]);
        }
    }
}

/// Mueve un archivo terminado a `dest_dir`, evitando colisiones y soportando unidades distintas (C: <-> D:).
pub fn move_file_to_dir(src: &Path, dest_dir: &Path) -> Result<PathBuf, String> {
    let _ = std::fs::create_dir_all(dest_dir);
    let file_name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Nombre de archivo invalido.".to_string())?;

    let mut dest = dest_dir.join(&file_name);
    if dest.exists() {
        let stem = src
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "media".to_string());
        let ext = src
            .extension()
            .map(|e| format!(".{}", e.to_string_lossy()))
            .unwrap_or_default();
        for idx in 1..=999 {
            let candidate = dest_dir.join(format!("{stem} ({idx}){ext}"));
            if !candidate.exists() {
                dest = candidate;
                break;
            }
        }
    }

    if std::fs::rename(src, &dest).is_ok() {
        return Ok(dest);
    }

    std::fs::copy(src, &dest)
        .map_err(|e| format!("Error moviendo archivo final a la carpeta de descargas: {e}"))?;
    let _ = std::fs::remove_file(src);
    Ok(dest)
}

pub struct YtDlpProgress {
    pub percent: f64,
    pub speed: String,
    pub eta: String,
    pub frag: Option<String>,
}

/// Parsea líneas de progreso estándar y HLS de yt-dlp (incluyendo `of ~  15.32MiB`, `Unknown B/s`, `ETA Unknown` y `(frag X/Y)`).
pub fn parse_ytdlp_progress_line(line: &str) -> Option<YtDlpProgress> {
    let pct_re = Regex::new(r"(?i)\[download\]\s+([\d\.]+)%").ok()?;
    let caps = pct_re.captures(line)?;
    let percent = caps.get(1)?.as_str().parse::<f64>().ok()?.clamp(0.0, 100.0);

    let speed = Regex::new(r"(?i)\bat\s+([\d\.]+\s*[KMGTP]?i?B/s)")
        .ok()
        .and_then(|re| re.captures(line))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().replace(' ', ""))
        .unwrap_or_else(|| "0 KB/s".to_string());

    let eta = Regex::new(r"(?i)\bETA\s+([0-9:]+)")
        .ok()
        .and_then(|re| re.captures(line))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
        .unwrap_or_else(|| "--:--".to_string());

    let frag = Regex::new(r"(?i)\(frag\s+(\d+/\d+)\)")
        .ok()
        .and_then(|re| re.captures(line))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string());

    Some(YtDlpProgress {
        percent,
        speed,
        eta,
        frag,
    })
}

pub struct DirectStreamOpts<'a> {
    pub url: &'a str,
    pub user_agent: &'a str,
    pub referer: Option<&'a str>,
    pub dest_path: &'a Path,
    pub max_bytes: usize,
    pub allow_image: bool,
    pub label: &'a str,
    pub max_percent: f64,
}

/// Descarga un archivo HTTP directo por chunks en Rust nativo con progreso en vivo (%, MB/s, ETA),
/// cancelación instantánea vía `tokio::select!` y validación anti-malware en los primeros bytes.
/// Devuelve `(content_type, header_bytes)`.
pub async fn stream_direct_http_to_file(
    client: &Client,
    opts: DirectStreamOpts<'_>,
    dm: &DownloadManager,
    job_id: &str,
    cancel_rx: &mut watch::Receiver<bool>,
) -> Result<(String, Vec<u8>), String> {
    if *cancel_rx.borrow() {
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    dm.update_job(job_id, |j| {
        j.status = "downloading".to_string();
        j.percent = 2.0;
        j.message = Some(format!("Conectando ({})...", opts.label));
    });

    let mut req = client.get(opts.url).header("User-Agent", opts.user_agent);
    if let Some(ref_url) = opts.referer {
        req = req.header("Referer", ref_url);
    }

    let mut resp = req
        .send()
        .await
        .map_err(|e| format!("Error conectando ({}): {e}", opts.label))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {} ({}).", resp.status().as_u16(), opts.label));
    }

    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let total_bytes = resp.content_length().unwrap_or(0);
    if total_bytes > 0 && (total_bytes as usize) > opts.max_bytes {
        return Err(format!(
            "El archivo supera el límite seguro de {} MB.",
            opts.max_bytes / (1024 * 1024)
        ));
    }

    let mut file = tokio::fs::File::create(opts.dest_path)
        .await
        .map_err(|e| format!("Error creando archivo temporal: {e}"))?;

    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut downloaded: u64 = 0;
    let mut header_bytes: Vec<u8> = Vec::with_capacity(64);
    let mut header_checked = false;

    loop {
        tokio::select! {
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    drop(file);
                    remove_file_with_retry(opts.dest_path).await;
                    return Err("Descarga cancelada por el usuario.".to_string());
                }
            }
            chunk_res = resp.chunk() => {
                match chunk_res {
                    Ok(Some(chunk)) => {
                        downloaded += chunk.len() as u64;
                        if (downloaded as usize) > opts.max_bytes {
                            drop(file);
                            remove_file_with_retry(opts.dest_path).await;
                            return Err(format!(
                                "El archivo supera el límite seguro de {} MB.",
                                opts.max_bytes / (1024 * 1024)
                            ));
                        }
                        if header_bytes.len() < 64 {
                            let need = 64 - header_bytes.len();
                            header_bytes.extend_from_slice(&chunk[..chunk.len().min(need)]);
                        }
                        if !header_checked && header_bytes.len() >= 16 {
                            header_checked = true;
                            if let Err(err) = verify_safe_media_bytes(&header_bytes, opts.allow_image) {
                                drop(file);
                                remove_file_with_retry(opts.dest_path).await;
                                return Err(err);
                            }
                        }

                        file.write_all(&chunk)
                            .await
                            .map_err(|e| format!("Error escribiendo archivo: {e}"))?;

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
                                    (ratio * opts.max_percent).max(3.0),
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
                        remove_file_with_retry(opts.dest_path).await;
                        return Err(format!("Error recibiendo datos ({}): {e}", opts.label));
                    }
                    Ok(None) => break,
                }
            }
        }
    }

    file.flush().await.ok();
    drop(file);

    if !header_checked && !header_bytes.is_empty() {
        if let Err(err) = verify_safe_media_bytes(&header_bytes, opts.allow_image) {
            remove_file_with_retry(opts.dest_path).await;
            return Err(err);
        }
    }

    Ok((content_type, header_bytes))
}

/// Extrae la línea más relevante de `stderr` de yt-dlp (priorizando `ERROR:`) y trunca de forma segura.
pub fn summarize_ytdlp_stderr(lines: &[String]) -> Option<String> {
    let error_line = lines
        .iter()
        .rev()
        .map(|l| l.trim())
        .find(|l| l.starts_with("ERROR:"));

    let chosen = error_line.or_else(|| {
        lines
            .iter()
            .rev()
            .map(|l| l.trim())
            .find(|l| !l.is_empty() && !l.starts_with("[debug]"))
    })?;

    // Acortar colas de documentación/wiki para mantener el mensaje legible en UI
    let trimmed = chosen
        .split(" Use --cookies-from-browser")
        .next()
        .unwrap_or(chosen)
        .split(" See  https://github.com/yt-dlp/")
        .next()
        .unwrap_or(chosen)
        .trim();

    let snippet: String = trimmed.chars().take(260).collect();
    if snippet.is_empty() {
        None
    } else {
        Some(snippet)
    }
}

/// Convierte la salida de error de `yt-dlp` en un mensaje claro en español para la UI.
pub fn format_ytdlp_error(code: Option<i32>, stderr_lines: &[String], is_inspect: bool) -> String {
    let summary = summarize_ytdlp_stderr(stderr_lines);
    let combined_lower = stderr_lines.join("\n").to_lowercase();

    let prefix = if is_inspect {
        "yt-dlp no pudo analizar el enlace"
    } else {
        "yt-dlp no pudo completar la descarga"
    };

    if combined_lower.contains("sign in to confirm")
        || combined_lower.contains("login_required")
    {
        return format!(
            "{prefix}: YouTube está solicitando verificación de sesión o limitando temporalmente esta red/IP (no se trata de un fallo de la app). Intenta nuevamente más tarde o cambia de red."
        );
    }
    if combined_lower.contains("http error 429") || combined_lower.contains("too many requests") {
        return format!(
            "{prefix}: YouTube respondió HTTP 429 (demasiadas solicitudes en tu red/IP). Espera unos minutos e intenta de nuevo."
        );
    }
    if combined_lower.contains("http error 403") {
        return format!(
            "{prefix}: el servidor respondió HTTP 403 (acceso denegado). Prueba pulsar «Actualizar motor yt-dlp» e intentar nuevamente."
        );
    }
    if combined_lower.contains("requested format is not available") {
        return format!(
            "{prefix}: la calidad o formato solicitado no está disponible para este enlace. Selecciona otra calidad o pulsa «Actualizar motor yt-dlp»."
        );
    }
    if combined_lower.contains("private video")
        || combined_lower.contains("members-only")
        || combined_lower.contains("subscriber_only")
    {
        return format!(
            "{prefix}: el video es privado o exclusivo para miembros."
        );
    }
    if combined_lower.contains("video unavailable") {
        return format!("{prefix}: el video no está disponible o fue eliminado.");
    }

    match summary {
        Some(msg) => format!("{prefix}: {msg}"),
        None => format!("yt-dlp finalizó con código {code:?}"),
    }
}

pub async fn run_ytdlp_download(
    bins: &BinaryPaths,
    opts: YtDlpDownloadOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    if *cancel_rx.borrow() {
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    let _ = std::fs::create_dir_all(&opts.output_dir);
    let staging = TempStagingDir::new(&dm.config.temp_dir, job_id);

    let mut args: Vec<String> = vec![
        "--ignore-config".into(),
        "-4".into(),
        "--socket-timeout".into(),
        "15".into(),
        "--concurrent-fragments".into(),
        "8".into(),
        "--newline".into(),
        "--no-exec".into(),
        "--no-playlist".into(),
        "-P".into(),
        staging.path.to_string_lossy().to_string(),
    ];

    if opts.no_check_certs {
        args.push("--no-check-certificates".into());
    }
    if cfg!(target_os = "windows") {
        args.push("--windows-filenames".into());
    }
    if bins.has_local_ffmpeg {
        args.push("--ffmpeg-location".into());
        args.push(bins.bin_dir.to_string_lossy().to_string());
    }
    if let Some(ref deno_path) = bins.deno_cmd {
        args.push("--js-runtimes".into());
        args.push(format!("deno:{deno_path}"));
    }
    if let Some(ref cookie_path) = opts.cookies_file {
        args.push("--cookies".into());
        args.push(cookie_path.to_string_lossy().to_string());
    }

    if opts.mode == "audio" {
        append_ytdlp_max_audio_args(&mut args, &opts.audio_format);
        if opts.embed_thumbnail {
            if opts.audio_format != "wav" {
                args.push("--embed-thumbnail".into());
            }
            args.push("--add-metadata".into());
        }
        args.extend(["-o".into(), "%(title).140s.%(ext)s".into()]);
    } else {
        let fmt = if opts.quality != "best" && opts.quality.chars().all(|c| c.is_ascii_digit()) {
            format!(
                "bestvideo[height<=?{q}]+bestaudio/best[height<=?{q}]/best",
                q = opts.quality
            )
        } else {
            "bestvideo+bestaudio/best".to_string()
        };
        args.extend([
            "-f".into(),
            fmt,
            "--merge-output-format".into(),
            "mp4".into(),
            "-o".into(),
            "%(title).140s [%(resolution)s].%(ext)s".into(),
        ]);
    }

    args.push("--".into());
    args.push(opts.url);

    let mut cmd = Command::new(&bins.yt_dlp_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args(&args).stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Error iniciando yt-dlp: {e}"))?;

    dm.update_job(job_id, |j| {
        if j.percent < 1.0 {
            j.status = "downloading".to_string();
            j.percent = 1.0;
            j.message = Some("Conectando con el motor de descarga...".to_string());
        }
    });

    let stdout = child.stdout.take().ok_or("No se pudo leer stdout de yt-dlp")?;
    let stderr = child.stderr.take();
    let stderr_task = tokio::spawn(async move {
        let mut collected: Vec<String> = Vec::new();
        if let Some(err_pipe) = stderr {
            let mut err_reader = BufReader::new(err_pipe).lines();
            while let Ok(Some(line)) = err_reader.next_line().await {
                if line.trim_start().starts_with("ERROR:") {
                    collected.push(line);
                } else {
                    if collected.len() >= 40 {
                        collected.remove(0);
                    }
                    collected.push(line);
                }
            }
        }
        collected
    });
    let mut reader = BufReader::new(stdout).lines();

    let dest_re = Regex::new(r"(?i)\[(?:download|Merger|ExtractAudio)\]\s+(?:Destination:|Merging formats into)\s+(.+)").unwrap();
    let already_re = Regex::new(r"(?i)\[download\]\s+(.+?)\s+has already been downloaded").unwrap();

    let mut detected_path: Option<PathBuf> = None;

    loop {
        tokio::select! {
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    kill_child_tree(&mut child).await;
                    stderr_task.abort();
                    remove_dir_with_retry(&staging.path).await;
                    return Err("Descarga cancelada por el usuario.".to_string());
                }
            }
            line_res = reader.next_line() => {
                match line_res {
                    Ok(Some(line)) => {
                        if let Some(caps) = dest_re.captures(&line) {
                            let cleaned = caps[1].trim().trim_matches('"').trim_matches('\'');
                            detected_path = Some(PathBuf::from(cleaned));
                            dm.update_job(job_id, |j| {
                                if j.percent < 2.0 {
                                    j.status = "downloading".to_string();
                                    j.message = Some("Iniciando transferencia de video...".to_string());
                                }
                            });
                        } else if let Some(caps) = already_re.captures(&line) {
                            let cleaned = caps[1].trim().trim_matches('"').trim_matches('\'');
                            detected_path = Some(PathBuf::from(cleaned));
                        }

                        if let Some(prog) = parse_ytdlp_progress_line(&line) {
                            let msg = match prog.frag {
                                Some(ref fr) => format!(
                                    "Descargando... {:.1}% (frag {fr})",
                                    prog.percent
                                ),
                                None if prog.speed != "0 KB/s" => {
                                    format!("Descargando... {:.1}% ({})", prog.percent, prog.speed)
                                }
                                None => format!("Descargando... {:.1}%", prog.percent),
                            };
                            dm.update_job(job_id, |j| {
                                j.status = "downloading".to_string();
                                j.percent = prog.percent;
                                j.speed = prog.speed.clone();
                                j.eta = prog.eta.clone();
                                j.message = Some(msg);
                            });
                        } else if line.contains("[Merger]") || line.contains("[ExtractAudio]") || line.contains("[ffmpeg]") {
                            dm.update_job(job_id, |j| {
                                j.status = "processing".to_string();
                                j.percent = 97.0;
                                j.message = Some("Procesando y empaquetando con FFmpeg...".to_string());
                            });
                        } else if line.contains("[hlsnative]") {
                            dm.update_job(job_id, |j| {
                                if j.percent < 2.0 {
                                    j.status = "downloading".to_string();
                                    j.message = Some("Descargando fragmentos HLS (×8 paralelo)...".to_string());
                                }
                            });
                        } else if line.contains("[twitter]")
                            || line.contains("[youtube]")
                            || line.contains("[facebook]")
                            || line.contains("[TikTok]")
                            || line.contains("[Instagram]")
                            || line.contains("[generic]")
                            || line.contains("[info]")
                        {
                            dm.update_job(job_id, |j| {
                                if j.percent < 2.0 {
                                    j.message = Some("Resolviendo enlace de máxima calidad...".to_string());
                                }
                            });
                        }
                    }
                    Ok(None) => break,
                    Err(_) => break,
                }
            }
        }
    }

    let status = child
        .wait()
        .await
        .map_err(|e| format!("Error esperando yt-dlp: {e}"))?;

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    let stderr_lines = timeout(Duration::from_secs(3), stderr_task)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or_default();

    if !status.success() {
        remove_dir_with_retry(&staging.path).await;
        return Err(format_ytdlp_error(status.code(), &stderr_lines, false));
    }

    let staged_file = detected_path
        .and_then(|p| {
            if p.exists() && !is_partial_or_temp_artifact(&p) {
                Some(p)
            } else {
                let joined = staging.path.join(&p);
                if joined.exists() && !is_partial_or_temp_artifact(&joined) {
                    Some(joined)
                } else {
                    None
                }
            }
        })
        .or_else(|| find_newest_file(&staging.path))
        .ok_or_else(|| "Descarga completada pero no se localizó el archivo final.".to_string())?;

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    let final_path = move_file_to_dir(&staged_file, &opts.output_dir)?;
    remove_dir_with_retry(&staging.path).await;
    Ok(final_path)
}

pub fn find_newest_file(dir: &Path) -> Option<PathBuf> {
    let entries = std::fs::read_dir(dir).ok()?;
    entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_file() && !is_partial_or_temp_artifact(p))
        .max_by_key(|p| {
            std::fs::metadata(p)
                .and_then(|m| m.modified())
                .ok()
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_youtube_video_id() {
        assert_eq!(
            extract_youtube_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s"),
            Some("dQw4w9WgXcQ".to_string())
        );
        assert_eq!(
            extract_youtube_video_id("https://youtu.be/jNQXAC9IVRw"),
            Some("jNQXAC9IVRw".to_string())
        );
        assert_eq!(
            extract_youtube_video_id("https://www.youtube.com/shorts/abcdefghijk"),
            Some("abcdefghijk".to_string())
        );
        assert_eq!(
            extract_youtube_video_id("https://music.youtube.com/watch?v=dQw4w9WgXcQ"),
            Some("dQw4w9WgXcQ".to_string())
        );
        assert_eq!(extract_youtube_video_id("https://example.com/video"), None);
    }

    #[test]
    fn test_staging_dir_ignores_ytdl_and_cleans_on_drop() {
        let base = std::env::temp_dir().join(format!(
            "mdu_stage_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let out_dir = base.join("out");
        let stage_path = {
            let stage = TempStagingDir::new(&base, "job_test_1");
            std::fs::write(
                stage.path.join("video [1280x720].fhls-1651.mp4.ytdl"),
                b"partial-meta",
            )
            .unwrap();
            std::fs::write(
                stage.path.join("video [1280x720].fhls-1651.mp4.part-Frag3"),
                b"partial-frag",
            )
            .unwrap();
            assert!(find_newest_file(&stage.path).is_none());

            let final_media = stage.path.join("video [1280x720].mp4");
            std::fs::write(&final_media, b"fake-mp4-data").unwrap();
            assert_eq!(find_newest_file(&stage.path), Some(final_media.clone()));

            let moved = move_file_to_dir(&final_media, &out_dir).unwrap();
            assert!(moved.exists());
            assert_eq!(moved.file_name().unwrap(), "video [1280x720].mp4");
            stage.path.clone()
        };

        assert!(!stage_path.exists());
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn test_parse_ytdlp_progress_line_standard_and_hls() {
        let std_line = "[download]  42.5% of   18.40MiB at    3.21MiB/s ETA 00:04";
        let p1 = parse_ytdlp_progress_line(std_line).expect("debe parsear progreso estándar");
        assert!((p1.percent - 42.5).abs() < 0.01);
        assert_eq!(p1.speed, "3.21MiB/s");
        assert_eq!(p1.eta, "00:04");
        assert_eq!(p1.frag, None);

        let hls_line = "[download]  16.7% of ~  15.32MiB at  Unknown B/s ETA Unknown (frag 4/24)";
        let p2 = parse_ytdlp_progress_line(hls_line).expect("debe parsear progreso HLS con ~ y Unknown");
        assert!((p2.percent - 16.7).abs() < 0.01);
        assert_eq!(p2.speed, "0 KB/s");
        assert_eq!(p2.eta, "--:--");
        assert_eq!(p2.frag.as_deref(), Some("4/24"));

        let hls_speed = "[download]  58.3% of ~  15.32MiB at    4.12MiB/s ETA 00:02 (frag 14/24)";
        let p3 = parse_ytdlp_progress_line(hls_speed).expect("debe parsear progreso HLS con velocidad");
        assert!((p3.percent - 58.3).abs() < 0.01);
        assert_eq!(p3.speed, "4.12MiB/s");
        assert_eq!(p3.eta, "00:02");
        assert_eq!(p3.frag.as_deref(), Some("14/24"));
    }

    #[test]
    fn test_max_audio_args_uses_cbr_320k_and_lossless_presets() {
        let mut mp3_args = Vec::new();
        append_ytdlp_max_audio_args(&mut mp3_args, "mp3");
        assert!(mp3_args.windows(2).any(|w| w == ["--audio-quality", "320K"]));
        assert!(mp3_args.iter().any(|a| a.contains("-b:a 320k")));
        assert!(mp3_args.windows(2).any(|w| w == ["-f", "bestaudio/best"]));

        let mut flac_args = Vec::new();
        append_ytdlp_max_audio_args(&mut flac_args, "flac");
        assert!(flac_args.windows(2).any(|w| w == ["--audio-format", "flac"]));
        assert!(flac_args.windows(2).any(|w| w == ["--audio-quality", "0"]));
    }

    #[test]
    fn test_format_ytdlp_error_and_stderr_summary() {
        let bot_lines = vec![
            "WARNING: [youtube] jNQXAC9IVRw: Unable to download webpage: HTTP Error 429: Too Many Requests".to_string(),
            "ERROR: [youtube] jNQXAC9IVRw: Sign in to confirm you're not a bot. Use --cookies-from-browser or --cookies for the authentication.".to_string(),
        ];
        let bot_msg = format_ytdlp_error(Some(1), &bot_lines, false);
        assert!(bot_msg.contains("verificación de sesión"));
        assert!(!bot_msg.contains("código Some(1)"));

        let fmt_lines = vec![
            "WARNING: something".to_string(),
            "ERROR: [youtube] abc: Requested format is not available.".to_string(),
        ];
        let fmt_msg = format_ytdlp_error(Some(1), &fmt_lines, false);
        assert!(fmt_msg.contains("Actualizar motor yt-dlp"));

        let generic_lines = vec![
            "WARNING: noisy warning".to_string(),
            "ERROR: custom extraction failure See  https://github.com/yt-dlp/yt-dlp/wiki/FAQ".to_string(),
        ];
        assert_eq!(
            summarize_ytdlp_stderr(&generic_lines).as_deref(),
            Some("ERROR: custom extraction failure")
        );

        let empty: Vec<String> = Vec::new();
        assert!(format_ytdlp_error(Some(2), &empty, false).contains("Some(2)"));
    }

    #[test]
    fn test_parse_innertube_player_response_guards_and_formats() {
        let login_req = json!({
            "playabilityStatus": { "status": "LOGIN_REQUIRED", "reason": "Sign in to confirm" }
        });
        assert!(parse_innertube_player_response(
            &login_req,
            "jNQXAC9IVRw",
            "https://www.youtube.com/watch?v=jNQXAC9IVRw"
        )
        .is_none());

        let unplayable = json!({
            "playabilityStatus": { "status": "UNPLAYABLE" },
            "videoDetails": { "title": "Test", "author": "Canal" }
        });
        assert!(parse_innertube_player_response(
            &unplayable,
            "abc12345678",
            "https://www.youtube.com/watch?v=abc12345678"
        )
        .is_none());

        let ok = json!({
            "playabilityStatus": { "status": "OK" },
            "videoDetails": {
                "title": "Demo &amp; Test",
                "author": "Canal Oficial",
                "lengthSeconds": "213",
                "viewCount": "42000",
                "thumbnail": {
                    "thumbnails": [
                        { "url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg" },
                        { "url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" }
                    ]
                }
            },
            "streamingData": {
                "adaptiveFormats": [
                    { "height": 0 },
                    { "height": 720 },
                    { "height": 2160 }
                ]
            }
        });
        let parsed = parse_innertube_player_response(
            &ok,
            "dQw4w9WgXcQ",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        )
        .expect("debe aceptar respuesta OK con videoDetails");
        assert_eq!(parsed["title"], "Demo & Test");
        assert_eq!(parsed["uploader"], "Canal Oficial");
        assert_eq!(parsed["durationFormatted"], "3:33");
        assert_eq!(parsed["viewCount"], 42000);
        assert_eq!(
            parsed["thumbnail"],
            "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        );
        assert_eq!(parsed["qualities"][0]["height"], 2160);
    }
}
