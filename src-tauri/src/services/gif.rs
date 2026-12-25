use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;

use chrono::Utc;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::watch;

use crate::config::BinaryPaths;
use crate::download_manager::DownloadManager;
use crate::security::validate_ffmpeg_timestamp;
use crate::services::ytdlp::{
    configure_hidden_command, kill_child_tree, move_file_to_dir, remove_dir_with_retry,
    TempStagingDir,
};
use crate::utils::sanitize_filename;

pub struct GifOptions {
    pub input_path: PathBuf,
    pub output_dir: PathBuf,
    pub quality: String,
    pub start_time: String,
    pub duration: u32,
    pub base_name: String,
}

pub async fn convert_video_to_gif(
    bins: &BinaryPaths,
    opts: GifOptions,
    dm: Arc<DownloadManager>,
    job_id: &str,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<PathBuf, String> {
    if !opts.input_path.exists() {
        return Err("El archivo de video de origen no existe.".to_string());
    }
    let _ = std::fs::create_dir_all(&opts.output_dir);

    let (scale_width, fps, max_colors) = match opts.quality.as_str() {
        "high" => (600, 20, 256),
        "light" => (320, 12, 128),
        _ => (480, 15, 256),
    };

    let clean_base = sanitize_filename(&opts.base_name, "Animacion", 60);
    let staging = TempStagingDir::new(&dm.config.temp_dir, job_id);
    let staged_target = staging
        .path
        .join(format!("{clean_base}_{}.gif", Utc::now().timestamp_millis()));

    dm.update_job(job_id, |j| {
        j.status = "processing".to_string();
        j.percent = 45.0;
        j.message = Some(format!(
            "Generando GIF ({}px @ {}fps con paleta Lanczos)...",
            scale_width, fps
        ));
    });

    let vf = format!(
        "fps={fps},scale={scale_width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors={max_colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5"
    );

    let safe_start = validate_ffmpeg_timestamp(&opts.start_time)?;
    let mut cmd = Command::new(&bins.ffmpeg_cmd);
    configure_hidden_command(&mut cmd);
    cmd.args([
        "-y",
        "-ss",
        &safe_start,
        "-t",
        &opts.duration.clamp(1, 60).to_string(),
        "-i",
        &opts.input_path.to_string_lossy(),
        "-vf",
        &vf,
        "-loop",
        "0",
        &staged_target.to_string_lossy(),
    ])
    .stdout(Stdio::null())
    .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Error al iniciar FFmpeg: {e}"))?;

    let stderr = child.stderr.take();
    let stderr_task = tokio::spawn(async move {
        let mut lines: Vec<String> = Vec::new();
        if let Some(pipe) = stderr {
            let mut reader = BufReader::new(pipe).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                if lines.len() >= 25 {
                    lines.remove(0);
                }
                lines.push(line);
            }
        }
        lines
    });

    let status = tokio::select! {
        _ = cancel_rx.changed() => {
            kill_child_tree(&mut child).await;
            stderr_task.abort();
            remove_dir_with_retry(&staging.path).await;
            return Err("Conversión a GIF cancelada.".to_string());
        }
        res = child.wait() => res.map_err(|e| format!("Error ejecutando FFmpeg: {e}"))?
    };

    let stderr_lines = tokio::time::timeout(std::time::Duration::from_secs(3), stderr_task)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or_default();

    if *cancel_rx.borrow() {
        remove_dir_with_retry(&staging.path).await;
        return Err("Conversión a GIF cancelada.".to_string());
    }

    if !status.success() || !staged_target.exists() {
        remove_dir_with_retry(&staging.path).await;
        let detail = stderr_lines
            .iter()
            .rev()
            .map(|l| l.trim())
            .find(|l| !l.is_empty())
            .map(|l| format!(": {}", l.chars().take(220).collect::<String>()))
            .unwrap_or_default();
        return Err(format!(
            "FFmpeg falló al generar el GIF (código {:?}){detail}",
            status.code()
        ));
    }

    let final_gif = move_file_to_dir(&staged_target, &opts.output_dir)?;
    remove_dir_with_retry(&staging.path).await;
    Ok(final_gif)
}
