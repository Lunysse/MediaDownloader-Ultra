use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;

use chrono::Utc;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::watch;

use crate::config::BinaryPaths;
use crate::download_manager::DownloadManager;
use crate::models::SpotifyTrack;
use crate::security::verify_safe_media_bytes;
use crate::services::ytdlp::{
    append_ytdlp_max_audio_args, configure_hidden_command, format_ytdlp_error, kill_child_tree,
    move_file_to_dir, parse_ytdlp_progress_line, remove_dir_with_retry, TempStagingDir,
};
use crate::utils::{format_duration, sanitize_filename};

const MAX_SPOTIFY_COVER_BYTES: usize = 15 * 1024 * 1024;

fn extract_best_spotify_cover(entity: &Value) -> String {
    let mut best_url = String::new();
    let mut best_w = 0u64;

    for pointer in ["/visualIdentity/image", "/coverArt/sources"] {
        if let Some(arr) = entity.pointer(pointer).and_then(|v| v.as_array()) {
            for item in arr {
                let Some(u) = item.get("url").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) else {
                    continue;
                };
                let w = item
                    .get("maxWidth")
                    .or_else(|| item.get("width"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(1);
                if w >= best_w || best_url.is_empty() {
                    best_w = w;
                    best_url = u.to_string();
                }
            }
        }
    }

    if best_url.contains("ab67616d00001e02") {
        best_url.replace("ab67616d00001e02", "ab67616d0000b273")
    } else if best_url.contains("ab67616d00004851") {
        best_url.replace("ab67616d00004851", "ab67616d0000b273")
    } else {
        best_url
    }
}

pub async fn get_spotify_details(client: &Client, raw_url: &str) -> Result<Value, String> {
    let parsed = url::Url::parse(raw_url).map_err(|_| "URL de Spotify inválida".to_string())?;
    let segments: Vec<&str> = parsed
        .path_segments()
        .map(|s| s.filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();

    // Ignorar prefijos tipo /intl-es/
    let clean_segs: Vec<&str> = segments
        .into_iter()
        .skip_while(|s| s.starts_with("intl-"))
        .collect();

    if clean_segs.len() < 2 {
        return Err("Enlace de Spotify no reconocido (usa track, album o playlist).".to_string());
    }

    let kind = clean_segs[0]; // track | album | playlist
    let id = clean_segs[1];
    let embed_url = format!("https://open.spotify.com/embed/{kind}/{id}");

    let html = client
        .get(&embed_url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Error conectando a Spotify: {e}"))?
        .text()
        .await
        .map_err(|e| format!("Error leyendo respuesta de Spotify: {e}"))?;

    let re = Regex::new(r#"(?s)<script id="__NEXT_DATA__"[^>]*>(.*?)</script>"#).unwrap();
    if let Some(caps) = re.captures(&html) {
        if let Ok(next_data) = serde_json::from_str::<Value>(&caps[1]) {
            if let Some(entity) = next_data
                .pointer("/props/pageProps/state/data/entity")
                .or_else(|| next_data.pointer("/props/pageProps/state/data"))
            {
                let title = entity
                    .get("name")
                    .or_else(|| entity.get("title"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("Spotify")
                    .to_string();

                let cover = extract_best_spotify_cover(entity);

                let year = entity
                    .pointer("/releaseDate/isoString")
                    .and_then(|v| v.as_str())
                    .map(|s| s.chars().take(4).collect::<String>())
                    .unwrap_or_default();

                let mut tracks = Vec::new();
                if let Some(track_list) = entity.get("trackList").and_then(|v| v.as_array()) {
                    for (idx, t) in track_list.iter().enumerate() {
                        let t_name = t
                            .get("title")
                            .or_else(|| t.get("name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("Pista")
                            .to_string();
                        let t_artist = t
                            .get("subtitle")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Desconocido")
                            .to_string();
                        let dur_ms = t.get("duration").and_then(|v| v.as_u64()).unwrap_or(0);
                        let preview = t
                            .pointer("/audioPreview/url")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());

                        tracks.push(SpotifyTrack {
                            index: idx + 1,
                            name: t_name,
                            artist: t_artist,
                            album: Some(title.clone()),
                            duration_formatted: Some(format_duration((dur_ms as f64) / 1000.0)),
                            duration: Some(dur_ms),
                            preview_url: preview,
                            cover: Some(cover.clone()),
                            year: if year.is_empty() { None } else { Some(year.clone()) },
                        });
                    }
                } else {
                    let artists: Vec<String> = entity
                        .get("artists")
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|a| a.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                                .collect()
                        })
                        .unwrap_or_default();
                    let artist_name = if artists.is_empty() {
                        entity
                            .get("subtitle")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Desconocido")
                            .to_string()
                    } else {
                        artists.join(", ")
                    };
                    let dur_ms = entity.get("duration").and_then(|v| v.as_u64()).unwrap_or(0);
                    let preview = entity
                        .pointer("/audioPreview/url")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());

                    tracks.push(SpotifyTrack {
                        index: 1,
                        name: title.clone(),
                        artist: artist_name,
                        album: Some(title.clone()),
                        duration_formatted: Some(format_duration((dur_ms as f64) / 1000.0)),
                        duration: Some(dur_ms),
                        preview_url: preview,
                        cover: Some(cover.clone()),
                        year: if year.is_empty() { None } else { Some(year.clone()) },
                    });
                }

                let main_artist = tracks
                    .first()
                    .map(|t| t.artist.clone())
                    .unwrap_or_else(|| "Spotify".to_string());

                return Ok(json!({
                    "platform": "spotify",
                    "type": kind,
                    "title": title,
                    "artist": main_artist,
                    "cover": cover,
                    "trackCount": tracks.len(),
                    "tracks": tracks
                }));
            }
        }
    }

    // Fallback oEmbed oficial de Spotify
    let oembed_url = format!("https://open.spotify.com/oembed?url={raw_url}");
    let oe: Value = client
        .get(&oembed_url)
        .send()
        .await
        .map_err(|e| format!("No se pudo consultar Spotify oEmbed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Error leyendo oEmbed de Spotify: {e}"))?;

    let title = oe
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Pista de Spotify")
        .to_string();
    let cover = oe
        .get("thumbnail_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let track = SpotifyTrack {
        index: 1,
        name: title.clone(),
        artist: "Spotify".to_string(),
        album: Some(title.clone()),
        duration_formatted: Some("N/A".to_string()),
        duration: None,
        preview_url: None,
        cover: Some(cover.clone()),
        year: None,
    };

    Ok(json!({
        "platform": "spotify",
        "type": kind,
        "title": title,
        "artist": "Spotify",
        "cover": cover,
        "trackCount": 1,
        "tracks": [track]
    }))
}

pub struct SpotifyDownloadOpts<'a> {
    pub track: &'a SpotifyTrack,
    pub audio_format: &'a str,
    pub output_dir: &'a Path,
    pub temp_dir: &'a Path,
}

pub async fn download_spotify_track(
    client: &Client,
    bins: &BinaryPaths,
    opts: SpotifyDownloadOpts<'_>,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    let SpotifyDownloadOpts {
        track,
        audio_format,
        output_dir,
        temp_dir,
    } = opts;
    let _ = std::fs::create_dir_all(output_dir);
    let _ = std::fs::create_dir_all(temp_dir);

    let clean_artist = sanitize_filename(&track.artist, "Artist", 80);
    let clean_title = sanitize_filename(&track.name, "Track", 100);
    let staging = TempStagingDir::new(temp_dir, job_id);
    let final_filename = format!("{clean_artist} - {clean_title}.{audio_format}");
    let staged_final = staging.path.join(&final_filename);

    let stamp = Utc::now().timestamp_millis();
    let temp_audio = staging.path.join(format!("spot_{stamp}.{audio_format}"));
    let temp_cover = staging.path.join(format!("cover_{stamp}.jpg"));

    dm.update_job(job_id, |j| {
        j.status = "preparing".to_string();
        j.percent = 8.0;
        j.message = Some(format!("Buscando pista HD: {} - {}", track.artist, track.name));
    });

    let mut has_cover = false;
    if let Some(ref cover_url) = track.cover {
        if !cover_url.is_empty() {
            if let Ok(resp) = client.get(cover_url).send().await {
                if resp.status().is_success() {
                    let size_ok = resp
                        .content_length()
                        .map(|n| (n as usize) <= MAX_SPOTIFY_COVER_BYTES)
                        .unwrap_or(true);
                    if size_ok {
                        if let Ok(bytes) = resp.bytes().await {
                            if bytes.len() <= MAX_SPOTIFY_COVER_BYTES
                                && verify_safe_media_bytes(&bytes, true).is_ok()
                                && std::fs::write(&temp_cover, &bytes).is_ok()
                            {
                                has_cover = true;
                            }
                        }
                    }
                }
            }
        }
    }

    if *cancel_rx.borrow() {
        let _ = std::fs::remove_file(&temp_cover);
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    let search_query = format!("ytsearch1:{} - {} audio", track.artist, track.name);
    let mut args = vec![
        "--ignore-config".to_string(),
        "-4".to_string(),
        "--socket-timeout".to_string(),
        "15".to_string(),
        "--concurrent-fragments".to_string(),
        "8".to_string(),
        "--newline".to_string(),
        "--no-exec".to_string(),
        "--no-playlist".to_string(),
        "-o".to_string(),
        temp_audio.to_string_lossy().to_string(),
    ];
    append_ytdlp_max_audio_args(&mut args, audio_format);
    if bins.has_local_ffmpeg {
        args.push("--ffmpeg-location".to_string());
        args.push(bins.bin_dir.to_string_lossy().to_string());
    }
    if let Some(ref deno_path) = bins.deno_cmd {
        args.push("--js-runtimes".to_string());
        args.push(format!("deno:{deno_path}"));
    }
    args.push("--".to_string());
    args.push(search_query);

    let mut cmd = Command::new(&bins.yt_dlp_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args(&args).stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Error iniciando yt-dlp para Spotify: {e}"))?;

    dm.update_job(job_id, |j| {
        j.status = "downloading".to_string();
        j.percent = 15.0;
        j.message = Some("Descargando audio de máxima fidelidad...".to_string());
    });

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

    if let Some(stdout) = child.stdout.take() {
        let mut reader = BufReader::new(stdout).lines();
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
                            if let Some(prog) = parse_ytdlp_progress_line(&line) {
                                let mapped = 15.0 + (prog.percent * 0.72);
                                let msg = if prog.speed != "0 KB/s" {
                                    format!("Descargando audio... {:.0}% ({})", prog.percent, prog.speed)
                                } else {
                                    format!("Descargando audio... {:.0}%", prog.percent)
                                };
                                dm.update_job(job_id, |j| {
                                    j.status = "downloading".to_string();
                                    j.percent = mapped.min(87.0);
                                    j.speed = prog.speed.clone();
                                    j.eta = prog.eta.clone();
                                    j.message = Some(msg);
                                });
                            } else if line.contains("[ExtractAudio]") || line.contains("[ffmpeg]") {
                                dm.update_job(job_id, |j| {
                                    j.status = "processing".to_string();
                                    j.percent = 88.0;
                                    j.message = Some(format!("Convirtiendo audio a {}...", audio_format.to_uppercase()));
                                });
                            }
                        }
                        Ok(None) | Err(_) => break,
                    }
                }
            }
        }
    }

    let exit_status = tokio::select! {
        _ = cancel_rx.changed() => {
            kill_child_tree(&mut child).await;
            stderr_task.abort();
            remove_dir_with_retry(&staging.path).await;
            return Err("Descarga cancelada por el usuario.".to_string());
        }
        res = child.wait() => {
            res.map_err(|e| format!("Error esperando descarga Spotify: {e}"))?
        }
    };

    let stderr_lines = tokio::time::timeout(std::time::Duration::from_secs(3), stderr_task)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or_default();

    if !exit_status.success() || !temp_audio.exists() {
        remove_dir_with_retry(&staging.path).await;
        if !exit_status.success() {
            return Err(format!(
                "{} ({})",
                format_ytdlp_error(exit_status.code(), &stderr_lines, false),
                track.name
            ));
        }
        return Err(format!("No se pudo descargar audio de {}", track.name));
    }

    dm.update_job(job_id, |j| {
        j.status = "tagging".to_string();
        j.percent = 90.0;
        j.message = Some("Incrustando portada y metadatos ID3 con FFmpeg...".to_string());
    });

    let can_embed_cover = has_cover && temp_cover.exists() && audio_format != "wav";
    let mut ff_args: Vec<String> = vec![
        "-y".into(),
        "-i".into(),
        temp_audio.to_string_lossy().to_string(),
    ];
    if can_embed_cover {
        ff_args.extend([
            "-i".into(),
            temp_cover.to_string_lossy().to_string(),
            "-map".into(),
            "0:a".into(),
            "-map".into(),
            "1:v".into(),
            "-c:a".into(),
            "copy".into(),
            "-c:v".into(),
            "mjpeg".into(),
            "-disposition:v".into(),
            "attached_pic".into(),
        ]);
    } else {
        ff_args.extend(["-c:a".into(), "copy".into()]);
    }
    if audio_format == "mp3" {
        ff_args.extend(["-id3v2_version".into(), "3".into()]);
    }
    ff_args.extend(["-metadata".into(), format!("title={}", track.name)]);
    ff_args.extend(["-metadata".into(), format!("artist={}", track.artist)]);
    if let Some(ref album) = track.album {
        ff_args.extend(["-metadata".into(), format!("album={album}")]);
    }
    if let Some(ref year) = track.year {
        ff_args.extend(["-metadata".into(), format!("date={year}")]);
    }
    ff_args.push(staged_final.to_string_lossy().to_string());

    let mut ff = Command::new(&bins.ffmpeg_cmd);
    configure_hidden_command(&mut ff);
    let mut ff_child = ff
        .args(&ff_args)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Error iniciando FFmpeg para Spotify: {e}"))?;

    let ff_ok = tokio::select! {
        _ = cancel_rx.changed() => {
            kill_child_tree(&mut ff_child).await;
            remove_dir_with_retry(&staging.path).await;
            return Err("Descarga cancelada por el usuario.".to_string());
        }
        res = ff_child.wait() => res.map(|s| s.success()).unwrap_or(false)
    };

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Descarga cancelada por el usuario.".to_string());
    }

    if !ff_ok || !staged_final.exists() {
        let _ = std::fs::rename(&temp_audio, &staged_final);
    }

    let final_path = move_file_to_dir(&staged_final, output_dir)?;
    remove_dir_with_retry(&staging.path).await;

    Ok(final_path)
}
