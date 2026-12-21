use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::watch;

use crate::config::BinaryPaths;
use crate::download_manager::DownloadManager;
use crate::services::gif::{convert_video_to_gif, GifOptions};
use crate::services::ytdlp::{
    configure_hidden_command, ffmpeg_audio_codec_args, kill_child_tree, move_file_to_dir,
    remove_dir_with_retry, TempStagingDir,
};
use crate::utils::sanitize_filename;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AluneVideoMeta {
    pub file_path: String,
    pub file_name: String,
    pub file_size: String,
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub video_codec: String,
    pub has_audio: bool,
    pub audio_codec: Option<String>,
    pub container: String,
}

#[derive(Debug, Clone)]
pub struct AluneExportOpts {
    pub input_path: PathBuf,
    pub output_dir: PathBuf,
    pub title: String,
    pub operation: String,
    pub video_format: String,
    pub audio_format: String,
    pub quality: String,
    pub fps: String,
    pub start_sec: f64,
    pub end_sec: f64,
}

#[derive(Debug, Clone)]
pub struct AluneExportOutput {
    pub primary_path: PathBuf,
    pub secondary_audio_path: Option<PathBuf>,
    pub video_ext: String,
    pub audio_ext: String,
}

pub fn format_ffmpeg_sec(sec: f64) -> String {
    let clamped = if sec.is_finite() && sec > 0.0 { sec } else { 0.0 };
    format!("{clamped:.3}")
}

pub fn format_hms_sec(sec: f64) -> String {
    let total = if sec.is_finite() && sec > 0.0 {
        sec.floor() as u64
    } else {
        0
    };
    let h = total / 3600;
    let m = (total % 3600) / 60;
    let s = total % 60;
    format!("{h:02}:{m:02}:{s:02}")
}

pub fn normalize_video_format(raw: &str, input_path: &Path) -> &'static str {
    let lower = raw.trim().to_lowercase();
    match lower.as_str() {
        "mp4" => "mp4",
        "mkv" => "mkv",
        "mov" => "mov",
        "webm" => "webm",
        "avi" => "avi",
        "source" | "original" => match input_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .as_deref()
        {
            Some("mkv") => "mkv",
            Some("mov") => "mov",
            Some("webm") => "webm",
            Some("avi") => "avi",
            _ => "mp4",
        },
        _ => "mp4",
    }
}

pub fn normalize_alune_audio_format(raw: &str) -> &'static str {
    match raw.trim().to_lowercase().as_str() {
        "mp3" => "mp3",
        "m4a" => "m4a",
        "flac" => "flac",
        "wav" => "wav",
        _ => "mp3",
    }
}

fn parse_fps_fraction(raw: &str) -> Option<f64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "0/0" {
        return None;
    }
    if let Some((num_s, den_s)) = trimmed.split_once('/') {
        let num: f64 = num_s.parse().ok()?;
        let den: f64 = den_s.parse().ok()?;
        if den > 0.0 && num > 0.0 {
            let val = num / den;
            if val.is_finite() && val <= 240.0 {
                return Some((val * 100.0).round() / 100.0);
            }
        }
        return None;
    }
    trimmed
        .parse::<f64>()
        .ok()
        .filter(|v| v.is_finite() && *v > 0.0 && *v <= 240.0)
        .map(|v| (v * 100.0).round() / 100.0)
}

pub async fn probe_video_metadata(
    bins: &BinaryPaths,
    path: &Path,
) -> Result<AluneVideoMeta, String> {
    if !path.is_file() {
        return Err("El archivo de video seleccionado no existe en disco.".to_string());
    }

    let mut cmd = Command::new(&bins.ffprobe_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args([
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        &path.to_string_lossy(),
    ])
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("No se pudo ejecutar ffprobe para inspeccionar el video: {e}"))?;

    if !output.status.success() {
        return Err(
            "No se pudo leer los metadatos del video con ffprobe. Verifica que el archivo no esté dañado."
                .to_string(),
        );
    }

    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Respuesta inválida de ffprobe: {e}"))?;

    let streams = parsed
        .get("streams")
        .and_then(|s| s.as_array())
        .cloned()
        .unwrap_or_default();

    let video_stream = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("video"));
    let audio_stream = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("audio"));

    let duration_format = parsed
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|d| d.is_finite() && *d > 0.0);

    let duration_stream = video_stream
        .and_then(|v| v.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|d| d.is_finite() && *d > 0.0);

    let duration = duration_format.or(duration_stream).unwrap_or(0.0);

    let width = video_stream
        .and_then(|v| v.get("width"))
        .and_then(|w| w.as_u64())
        .unwrap_or(1920) as u32;
    let height = video_stream
        .and_then(|v| v.get("height"))
        .and_then(|h| h.as_u64())
        .unwrap_or(1080) as u32;

    let fps = video_stream
        .and_then(|v| {
            v.get("avg_frame_rate")
                .and_then(|r| r.as_str())
                .and_then(parse_fps_fraction)
                .or_else(|| {
                    v.get("r_frame_rate")
                        .and_then(|r| r.as_str())
                        .and_then(parse_fps_fraction)
                })
        })
        .unwrap_or(30.0);

    let video_codec = video_stream
        .and_then(|v| v.get("codec_name"))
        .and_then(|c| c.as_str())
        .unwrap_or("h264")
        .to_uppercase();

    let audio_codec = audio_stream
        .and_then(|a| a.get("codec_name"))
        .and_then(|c| c.as_str())
        .map(|s| s.to_uppercase());

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "video.mp4".to_string());
    let container = path
        .extension()
        .map(|e| e.to_string_lossy().to_uppercase())
        .unwrap_or_else(|| "MP4".to_string());

    Ok(AluneVideoMeta {
        file_path: path.to_string_lossy().to_string(),
        file_name,
        file_size: DownloadManager::file_size_label(path),
        duration,
        width,
        height,
        fps,
        video_codec,
        has_audio: audio_stream.is_some(),
        audio_codec,
        container,
    })
}

fn validate_trim_bounds(start_sec: f64, end_sec: f64) -> Result<(f64, f64, f64), String> {
    let start = if start_sec.is_finite() && start_sec >= 0.0 {
        start_sec
    } else {
        0.0
    };
    let end = if end_sec.is_finite() && end_sec > start {
        end_sec
    } else {
        return Err("El punto de salida (Out) debe ser mayor que el punto de entrada (In).".to_string());
    };
    let clip_duration = (end - start).max(0.1);
    Ok((start, end, clip_duration))
}

fn should_stream_copy(
    quality: &str,
    fps: &str,
    target_ext: &str,
    source_path: &Path,
) -> bool {
    let src_ext = source_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();
    let fps_original = fps.trim().eq_ignore_ascii_case("original");
    let copy_quality = matches!(quality.trim().to_lowercase().as_str(), "copy" | "original");
    copy_quality && fps_original && (src_ext == target_ext || (src_ext == "m4v" && target_ext == "mp4"))
}

pub fn build_video_export_args(
    opts: &AluneExportOpts,
    target_ext: &str,
    staged_target: &Path,
    strip_audio: bool,
) -> Result<Vec<String>, String> {
    let (start, _end, clip_duration) = validate_trim_bounds(opts.start_sec, opts.end_sec)?;
    let can_copy = should_stream_copy(&opts.quality, &opts.fps, target_ext, &opts.input_path);

    let mut args = vec![
        "-y".to_string(),
        "-ss".to_string(),
        format_ffmpeg_sec(start),
        "-t".to_string(),
        format_ffmpeg_sec(clip_duration),
        "-i".to_string(),
        opts.input_path.to_string_lossy().to_string(),
        "-map".to_string(),
        "0:v:0".to_string(),
    ];

    if strip_audio {
        args.push("-an".to_string());
    } else {
        args.push("-map".to_string());
        args.push("0:a?".to_string());
    }

    if can_copy {
        args.extend(["-c:v".to_string(), "copy".to_string()]);
        if !strip_audio {
            args.extend(["-c:a".to_string(), "copy".to_string()]);
        }
    } else {
        let mut vf_parts: Vec<String> = Vec::new();
        match opts.quality.trim().to_lowercase().as_str() {
            "light" => vf_parts.push("scale=-2:min'(480,ih)'".to_string()),
            "medium" => vf_parts.push("scale=-2:min'(720,ih)'".to_string()),
            "high" => vf_parts.push("scale=-2:min'(1080,ih)'".to_string()),
            _ => {}
        }
        if let Ok(target_fps) = opts.fps.trim().parse::<u32>() {
            if (15..=120).contains(&target_fps) {
                vf_parts.push(format!("fps={target_fps}"));
            }
        }
        if !vf_parts.is_empty() {
            args.extend(["-vf".to_string(), vf_parts.join(",")]);
        }

        let crf = match opts.quality.trim().to_lowercase().as_str() {
            "copy" | "original" => "17",
            "high" => "20",
            "medium" => "23",
            "light" => "26",
            _ => "20",
        };

        if target_ext == "webm" {
            args.extend([
                "-c:v".to_string(),
                "libvpx-vp9".to_string(),
                "-crf".to_string(),
                crf.to_string(),
                "-b:v".to_string(),
                "0".to_string(),
                "-deadline".to_string(),
                "realtime".to_string(),
                "-cpu-used".to_string(),
                "5".to_string(),
                "-row-mt".to_string(),
                "1".to_string(),
            ]);
            if !strip_audio {
                args.extend(["-c:a".to_string(), "libopus".to_string(), "-b:a".to_string(), "192k".to_string()]);
            }
        } else {
            args.extend([
                "-c:v".to_string(),
                "libx264".to_string(),
                "-preset".to_string(),
                "veryfast".to_string(),
                "-crf".to_string(),
                crf.to_string(),
                "-pix_fmt".to_string(),
                "yuv420p".to_string(),
            ]);
            if !strip_audio {
                if target_ext == "avi" {
                    args.extend([
                        "-c:a".to_string(),
                        "libmp3lame".to_string(),
                        "-b:a".to_string(),
                        "320k".to_string(),
                        "-ar".to_string(),
                        "48000".to_string(),
                    ]);
                } else {
                    args.extend([
                        "-c:a".to_string(),
                        "aac".to_string(),
                        "-b:a".to_string(),
                        "320k".to_string(),
                        "-ar".to_string(),
                        "48000".to_string(),
                    ]);
                }
            }
        }
    }

    if matches!(target_ext, "mp4" | "mov") {
        args.extend(["-movflags".to_string(), "+faststart".to_string()]);
    }

    args.extend([
        "-threads".to_string(),
        "0".to_string(),
        "-progress".to_string(),
        "pipe:1".to_string(),
        "-nostats".to_string(),
        staged_target.to_string_lossy().to_string(),
    ]);

    Ok(args)
}

pub fn build_audio_extract_args(
    opts: &AluneExportOpts,
    audio_ext: &str,
    staged_target: &Path,
) -> Result<Vec<String>, String> {
    let (start, _end, clip_duration) = validate_trim_bounds(opts.start_sec, opts.end_sec)?;
    let mut args = vec![
        "-y".to_string(),
        "-ss".to_string(),
        format_ffmpeg_sec(start),
        "-t".to_string(),
        format_ffmpeg_sec(clip_duration),
        "-i".to_string(),
        opts.input_path.to_string_lossy().to_string(),
        "-vn".to_string(),
        "-map".to_string(),
        "0:a:0".to_string(),
    ];

    args.extend(ffmpeg_audio_codec_args(audio_ext));

    args.extend([
        "-threads".to_string(),
        "0".to_string(),
        "-progress".to_string(),
        "pipe:1".to_string(),
        "-nostats".to_string(),
        staged_target.to_string_lossy().to_string(),
    ]);

    Ok(args)
}

#[allow(clippy::too_many_arguments)]
async fn run_ffmpeg_with_progress(
    ffmpeg_cmd: &str,
    args: &[String],
    clip_duration: f64,
    dm: &Arc<DownloadManager>,
    job_id: &str,
    cancel_rx: &mut watch::Receiver<bool>,
    pct_range: (f64, f64),
    phase_label: &str,
) -> Result<(), String> {
    let mut cmd = Command::new(ffmpeg_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("No se pudo iniciar FFmpeg en Alune: {e}"))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Error leyendo progreso de FFmpeg.".to_string())?;
    let stderr_handle = child.stderr.take().map(|mut pipe| {
        tokio::spawn(async move {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf).await;
            String::from_utf8_lossy(&buf).to_string()
        })
    });
    let mut reader = BufReader::new(stdout).lines();

    let (p_start, p_end) = pct_range;
    dm.update_job(job_id, |j| {
        j.status = "processing".to_string();
        j.percent = p_start;
        j.message = Some(phase_label.to_string());
    });

    let safe_dur = clip_duration.max(0.25);

    loop {
        tokio::select! {
            _ = cancel_rx.changed() => {
                kill_child_tree(&mut child).await;
                return Err("Renderizado de Alune Studio cancelado.".to_string());
            }
            line_res = reader.next_line() => {
                match line_res {
                    Ok(Some(line)) => {
                        if let Some(raw_us) = line.strip_prefix("out_time_us=") {
                            if let Ok(us) = raw_us.trim().parse::<f64>() {
                                let ratio = ((us / 1_000_000.0) / safe_dur).clamp(0.0, 1.0);
                                let pct = p_start + ratio * (p_end - p_start);
                                dm.update_job(job_id, |j| {
                                    j.status = "processing".to_string();
                                    j.percent = (pct * 10.0).round() / 10.0;
                                    j.message = Some(phase_label.to_string());
                                });
                            }
                        }
                    }
                    Ok(None) => break,
                    Err(_) => break,
                }
            }
        }
    }

    let status = tokio::select! {
        _ = cancel_rx.changed() => {
            kill_child_tree(&mut child).await;
            return Err("Renderizado de Alune Studio cancelado.".to_string());
        }
        res = child.wait() => {
            res.map_err(|e| format!("Error esperando a FFmpeg en Alune: {e}"))?
        }
    };

    if !status.success() {
        let stderr = match stderr_handle {
            Some(h) => h.await.unwrap_or_default(),
            None => String::new(),
        };
        let tail = stderr
            .lines()
            .rev()
            .take(3)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join(" | ");
        return Err(if tail.is_empty() {
            "FFmpeg devolvió un error procesando el video en Alune.".to_string()
        } else {
            format!("Error de FFmpeg en Alune: {tail}")
        });
    }

    Ok(())
}

pub async fn run_alune_export(
    bins: &BinaryPaths,
    opts: AluneExportOpts,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<AluneExportOutput, String> {
    if !opts.input_path.is_file() {
        return Err("El archivo de video origen ya no existe en disco.".to_string());
    }
    let _ = std::fs::create_dir_all(&opts.output_dir);

    let (_start, _end, clip_duration) = validate_trim_bounds(opts.start_sec, opts.end_sec)?;
    let op = opts.operation.trim().to_lowercase();
    let video_ext = normalize_video_format(&opts.video_format, &opts.input_path).to_string();
    let audio_ext = normalize_alune_audio_format(&opts.audio_format).to_string();
    let clean_base = sanitize_filename(&opts.title, "Alune_Edit", 56);
    let ts = Utc::now().timestamp_millis();

    let staging = TempStagingDir::new(&dm.config.temp_dir, job_id);

    let result = match op.as_str() {
        "gif" => {
            let gif_quality = match opts.quality.trim().to_lowercase().as_str() {
                "high" | "copy" | "original" => "high",
                "light" => "light",
                _ => "medium",
            };
            let gif_dur = clip_duration.round().clamp(1.0, 60.0) as u32;
            convert_video_to_gif(
                bins,
                GifOptions {
                    input_path: opts.input_path.clone(),
                    output_dir: opts.output_dir.clone(),
                    quality: gif_quality.to_string(),
                    start_time: format_hms_sec(opts.start_sec),
                    duration: gif_dur,
                    base_name: opts.title.clone(),
                },
                dm,
                job_id,
                cancel_rx,
            )
            .await
            .map(|final_gif| AluneExportOutput {
                primary_path: final_gif,
                secondary_audio_path: None,
                video_ext: "gif".to_string(),
                audio_ext,
            })
        }
        "audio_only" => {
            let staged_audio = staging.path.join(format!("{clean_base}_audio_{ts}.{audio_ext}"));
            let args = build_audio_extract_args(&opts, &audio_ext, &staged_audio)?;
            match run_ffmpeg_with_progress(
                &bins.ffmpeg_cmd,
                &args,
                clip_duration,
                &dm,
                job_id,
                &mut cancel_rx,
                (5.0, 95.0),
                &format!("Extrayendo audio ({})...", audio_ext.to_uppercase()),
            )
            .await
            {
                Ok(()) => match move_file_to_dir(&staged_audio, &opts.output_dir) {
                    Ok(final_audio) => Ok(AluneExportOutput {
                        primary_path: final_audio,
                        secondary_audio_path: None,
                        video_ext: audio_ext.clone(),
                        audio_ext,
                    }),
                    Err(e) => Err(e),
                },
                Err(e) => Err(e),
            }
        }
        "split" => {
            let staged_video = staging.path.join(format!("{clean_base}_sin_audio_{ts}.{video_ext}"));
            let staged_audio = staging.path.join(format!("{clean_base}_pista_audio_{ts}.{audio_ext}"));
            let v_args = build_video_export_args(&opts, &video_ext, &staged_video, true)?;
            match run_ffmpeg_with_progress(
                &bins.ffmpeg_cmd,
                &v_args,
                clip_duration,
                &dm,
                job_id,
                &mut cancel_rx,
                (5.0, 55.0),
                &format!("Separando video (.{})...", video_ext.to_uppercase()),
            )
            .await
            {
                Ok(()) => {
                    let a_args = build_audio_extract_args(&opts, &audio_ext, &staged_audio)?;
                    let audio_res = run_ffmpeg_with_progress(
                        &bins.ffmpeg_cmd,
                        &a_args,
                        clip_duration,
                        &dm,
                        job_id,
                        &mut cancel_rx,
                        (55.0, 95.0),
                        &format!("Separando pista de audio (.{})...", audio_ext.to_uppercase()),
                    )
                    .await;

                    match move_file_to_dir(&staged_video, &opts.output_dir) {
                        Ok(final_video) => {
                            let final_audio = match audio_res {
                                Ok(_) if staged_audio.is_file() => {
                                    Some(move_file_to_dir(&staged_audio, &opts.output_dir)?)
                                }
                                Ok(_) => None,
                                Err(e) => {
                                    if e.contains("matches no streams") || e.contains("Stream specifier") {
                                        None
                                    } else {
                                        remove_dir_with_retry(&staging.path).await;
                                        return Err(e);
                                    }
                                }
                            };
                            Ok(AluneExportOutput {
                                primary_path: final_video,
                                secondary_audio_path: final_audio,
                                video_ext,
                                audio_ext,
                            })
                        }
                        Err(e) => Err(e),
                    }
                }
                Err(e) => Err(e),
            }
        }
        "mute" => {
            let staged_video = staging.path.join(format!("{clean_base}_mute_{ts}.{video_ext}"));
            let args = build_video_export_args(&opts, &video_ext, &staged_video, true)?;
            match run_ffmpeg_with_progress(
                &bins.ffmpeg_cmd,
                &args,
                clip_duration,
                &dm,
                job_id,
                &mut cancel_rx,
                (5.0, 95.0),
                &format!("Quitando audio y renderizando .{}...", video_ext.to_uppercase()),
            )
            .await
            {
                Ok(()) => match move_file_to_dir(&staged_video, &opts.output_dir) {
                    Ok(final_video) => Ok(AluneExportOutput {
                        primary_path: final_video,
                        secondary_audio_path: None,
                        video_ext,
                        audio_ext,
                    }),
                    Err(e) => Err(e),
                },
                Err(e) => Err(e),
            }
        }
        _ => {
            let staged_video = staging.path.join(format!("{clean_base}_alune_{ts}.{video_ext}"));
            let args = build_video_export_args(&opts, &video_ext, &staged_video, false)?;
            let copy_fast = should_stream_copy(&opts.quality, &opts.fps, &video_ext, &opts.input_path);
            let label = if copy_fast {
                format!("Recortando sin pérdida (.{})...", video_ext.to_uppercase())
            } else {
                format!("Exportando video (.{})...", video_ext.to_uppercase())
            };
            match run_ffmpeg_with_progress(
                &bins.ffmpeg_cmd,
                &args,
                clip_duration,
                &dm,
                job_id,
                &mut cancel_rx,
                (5.0, 95.0),
                &label,
            )
            .await
            {
                Ok(()) => match move_file_to_dir(&staged_video, &opts.output_dir) {
                    Ok(final_video) => Ok(AluneExportOutput {
                        primary_path: final_video,
                        secondary_audio_path: None,
                        video_ext,
                        audio_ext,
                    }),
                    Err(e) => Err(e),
                },
                Err(e) => Err(e),
            }
        }
    };

    remove_dir_with_retry(&staging.path).await;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_opts(quality: &str, fps: &str, op: &str) -> AluneExportOpts {
        AluneExportOpts {
            input_path: PathBuf::from("C:/videos/demo.mp4"),
            output_dir: PathBuf::from("C:/out"),
            title: "Mi Clip".to_string(),
            operation: op.to_string(),
            video_format: "mp4".to_string(),
            audio_format: "mp3".to_string(),
            quality: quality.to_string(),
            fps: fps.to_string(),
            start_sec: 1.5,
            end_sec: 9.25,
        }
    }

    #[test]
    fn test_stream_copy_only_when_matching_container_original_fps_and_copy_quality() {
        let opts = sample_opts("copy", "original", "trim");
        let args = build_video_export_args(&opts, "mp4", Path::new("C:/tmp/out.mp4"), false).unwrap();
        assert!(args.windows(2).any(|w| w == ["-c:v", "copy"]));
        assert!(args.windows(2).any(|w| w == ["-c:a", "copy"]));
        assert!(!args.iter().any(|a| a == "-vf"));

        let args_diff_ext = build_video_export_args(&opts, "mkv", Path::new("C:/tmp/out.mkv"), false).unwrap();
        assert!(args_diff_ext.windows(2).any(|w| w == ["-c:v", "libx264"]));
    }

    #[test]
    fn test_mute_adds_an_flag_and_no_audio_map() {
        let opts = sample_opts("high", "60", "mute");
        let args = build_video_export_args(&opts, "mp4", Path::new("C:/tmp/out.mp4"), true).unwrap();
        assert!(args.iter().any(|a| a == "-an"));
        assert!(!args.iter().any(|a| a == "0:a?"));
        assert!(args.iter().any(|a| a.contains("fps=60")));
        assert!(args.iter().any(|a| a.contains("1080")));
    }

    #[test]
    fn test_invalid_trim_bounds_rejected() {
        let mut opts = sample_opts("copy", "original", "trim");
        opts.start_sec = 10.0;
        opts.end_sec = 5.0;
        assert!(build_video_export_args(&opts, "mp4", Path::new("C:/tmp/out.mp4"), false).is_err());
    }

    #[test]
    fn test_parse_fps_fraction_handles_standard_rates() {
        assert_eq!(parse_fps_fraction("30000/1001"), Some(29.97));
        assert_eq!(parse_fps_fraction("60/1"), Some(60.0));
        assert_eq!(parse_fps_fraction("0/0"), None);
    }

    #[test]
    fn test_avi_and_max_320k_audio_presets() {
        let opts_avi = sample_opts("high", "30", "trim");
        let args = build_video_export_args(&opts_avi, "avi", Path::new("C:/tmp/out.avi"), false).unwrap();
        assert!(args.windows(2).any(|w| w == ["-c:a", "libmp3lame"]));
        assert!(args.windows(2).any(|w| w == ["-b:a", "320k"]));

        let args_m4a = build_audio_extract_args(&opts_avi, "m4a", Path::new("C:/tmp/out.m4a")).unwrap();
        assert!(args_m4a.windows(2).any(|w| w == ["-c:a", "aac"]));
        assert!(args_m4a.windows(2).any(|w| w == ["-b:a", "320k"]));
        assert_eq!(format_hms_sec(65.9), "00:01:05");
    }
}
