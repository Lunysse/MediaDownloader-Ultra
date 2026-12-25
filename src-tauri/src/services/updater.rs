use std::fs;
use std::path::{Path, PathBuf};

use reqwest::redirect::Policy;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use url::Url;

use crate::config::AppConfigState;
use crate::security::is_private_or_blocked_host;
use crate::services::ytdlp::configure_hidden_command;
use crate::utils::sanitize_filename;

/// ============================================================================
/// CONFIGURACIÓN GLOBAL DE ACTUALIZACIONES (ÚNICO PUNTO DE CAMBIO)
/// ============================================================================
/// 1. Repositorio público oficial en GitHub para el canal global de actualizaciones.
///    Para lanzar una nueva versión global basta ejecutar `npm run release:github`.
/// 2. Si en el futuro contratas un dominio propio, coloca la URL completa en CUSTOM_MANIFEST_URL
///    (ej. "https://tudominio.com/updates/latest.json") y agrega el dominio a ALLOWED_CUSTOM_HOSTS.
pub const GITHUB_REPO: &str = "Lunysse/MediaDownloader-Ultra";
pub const CUSTOM_MANIFEST_URL: &str = "";
pub const ALLOWED_CUSTOM_HOSTS: &[&str] = &[];

const MAX_UPDATE_BYTES: u64 = 250 * 1024 * 1024; // 250 MB

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateManifest {
    pub version: String,
    #[serde(default)]
    pub released_at: Option<String>,
    #[serde(default)]
    pub mandatory: bool,
    #[serde(default)]
    pub notes: Vec<String>,
    pub download_url: String,
    pub sha256: String,
    #[serde(default)]
    pub size_mb: Option<f64>,
    #[serde(default)]
    pub release_page_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub configured: bool,
    pub available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub released_at: Option<String>,
    pub mandatory: bool,
    pub notes: Vec<String>,
    pub download_url: Option<String>,
    pub sha256: Option<String>,
    pub size_mb: Option<f64>,
    pub release_page_url: Option<String>,
    pub is_portable: bool,
}

pub fn current_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn is_updater_configured() -> bool {
    !CUSTOM_MANIFEST_URL.trim().is_empty()
        || (!GITHUB_REPO.trim().is_empty() && !GITHUB_REPO.starts_with("PENDIENTE/"))
}

pub fn github_issues_url() -> Option<String> {
    if !GITHUB_REPO.trim().is_empty() && !GITHUB_REPO.starts_with("PENDIENTE/") {
        Some(format!("https://github.com/{}/issues/new", GITHUB_REPO.trim()))
    } else {
        None
    }
}

pub fn manifest_url() -> Option<String> {
    if !CUSTOM_MANIFEST_URL.trim().is_empty() {
        return Some(CUSTOM_MANIFEST_URL.trim().to_string());
    }
    if is_updater_configured() {
        return Some(format!(
            "https://github.com/{}/releases/latest/download/latest.json",
            GITHUB_REPO.trim()
        ));
    }
    None
}

fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let clean = raw
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()?;
    let mut parts = clean.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

/// Devuelve true únicamente si `remote` es estrictamente mayor que `current` (SemVer).
pub fn compare_semver(remote: &str, current: &str) -> bool {
    match (parse_semver(remote), parse_semver(current)) {
        (Some(r), Some(c)) => r > c,
        _ => false,
    }
}

/// Valida que la URL de descarga o release pertenezca exclusivamente a nuestro repositorio oficial
/// en GitHub o a un dominio propio autorizado (siempre sobre HTTPS).
pub fn is_trusted_update_url_for_repo(
    raw: &str,
    repo: &str,
    custom_hosts: &[&str],
) -> Result<String, String> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed).map_err(|_| "URL de actualización inválida.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Las actualizaciones solo se permiten sobre HTTPS seguro.".to_string());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "La URL de actualización no contiene host.".to_string())?
        .to_lowercase();

    if is_private_or_blocked_host(&host) {
        return Err("Host privado o local bloqueado en actualización (SSRF Guard).".to_string());
    }

    if host == "github.com" {
        let repo_low = repo.trim().to_lowercase();
        let expected_releases = format!("/{repo_low}/releases/");
        let expected_issues = format!("/{repo_low}/issues");
        let path_low = parsed.path().to_lowercase();
        if !path_low.starts_with(&expected_releases) && !path_low.starts_with(&expected_issues) {
            return Err("La URL de GitHub no pertenece al repositorio oficial autorizado.".to_string());
        }
        return Ok(trimmed.to_string());
    }

    if matches!(
        host.as_str(),
        "objects.githubusercontent.com"
            | "release-assets.githubusercontent.com"
            | "github-releases.githubusercontent.com"
    ) {
        return Ok(trimmed.to_string());
    }

    if custom_hosts
        .iter()
        .any(|allowed| host == allowed.to_lowercase())
    {
        return Ok(trimmed.to_string());
    }

    Err(format!(
        "Origen de actualización no autorizado ({host})."
    ))
}

pub fn is_trusted_update_url(raw: &str) -> Result<String, String> {
    is_trusted_update_url_for_repo(raw, GITHUB_REPO, ALLOWED_CUSTOM_HOSTS)
}

pub fn verify_sha256_hex(actual_hex: &str, expected_hex: &str) -> bool {
    let a = actual_hex.trim().to_lowercase();
    let e = expected_hex.trim().to_lowercase();
    if a.len() != 64 || e.len() != 64 {
        return false;
    }
    if !a.bytes().all(|b| b.is_ascii_hexdigit()) || !e.bytes().all(|b| b.is_ascii_hexdigit()) {
        return false;
    }
    a.as_bytes().ct_eq(e.as_bytes()).into()
}

pub async fn check_for_updates(
    client: &Client,
    is_portable: bool,
) -> Result<UpdateCheckResult, String> {
    let current = current_app_version().to_string();
    let Some(url) = manifest_url() else {
        return Ok(UpdateCheckResult {
            configured: false,
            available: false,
            current_version: current.clone(),
            latest_version: current,
            released_at: None,
            mandatory: false,
            notes: Vec::new(),
            download_url: None,
            sha256: None,
            size_mb: None,
            release_page_url: None,
            is_portable,
        });
    };

    let resp = client
        .get(&url)
        .header("Accept", "application/json")
        .header("User-Agent", format!("MediaDownloaderUltra/{current}"))
        .send()
        .await
        .map_err(|e| format!("No se pudo consultar actualizaciones: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "El servidor de actualizaciones respondió HTTP {}.",
            resp.status().as_u16()
        ));
    }

    let manifest: UpdateManifest = resp
        .json()
        .await
        .map_err(|e| format!("Manifiesto de actualización inválido: {e}"))?;

    let safe_download = is_trusted_update_url(&manifest.download_url)?;
    if manifest.sha256.trim().len() != 64
        || !manifest
            .sha256
            .trim()
            .bytes()
            .all(|b| b.is_ascii_hexdigit())
    {
        return Err("El manifiesto no contiene un hash SHA-256 válido.".to_string());
    }

    let safe_release_page = manifest
        .release_page_url
        .as_deref()
        .and_then(|u| is_trusted_update_url(u).ok())
        .or_else(|| {
            if !GITHUB_REPO.starts_with("PENDIENTE/") {
                Some(format!(
                    "https://github.com/{}/releases/tag/v{}",
                    GITHUB_REPO.trim(),
                    manifest.version.trim().trim_start_matches(['v', 'V'])
                ))
            } else {
                None
            }
        });

    let available = compare_semver(&manifest.version, &current);

    Ok(UpdateCheckResult {
        configured: true,
        available,
        current_version: current,
        latest_version: manifest.version.trim().trim_start_matches(['v', 'V']).to_string(),
        released_at: manifest.released_at,
        mandatory: manifest.mandatory,
        notes: manifest.notes,
        download_url: Some(safe_download),
        sha256: Some(manifest.sha256.trim().to_lowercase()),
        size_mb: manifest.size_mb,
        release_page_url: safe_release_page,
        is_portable,
    })
}

pub async fn download_and_install_update(
    app: AppHandle,
    updates_dir: &Path,
    download_url: String,
    expected_sha256: String,
    latest_version: String,
) -> Result<(), String> {
    let safe_url = is_trusted_update_url(&download_url)?;
    if expected_sha256.trim().len() != 64 {
        return Err("Hash SHA-256 esperado inválido.".to_string());
    }

    // Cliente HTTP dedicado con timeout amplio para descargas de instaladores grandes + SSRF guard en redirecciones
    let dl_client = Client::builder()
        .local_address(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED))
        .connect_timeout(std::time::Duration::from_secs(12))
        .timeout(std::time::Duration::from_secs(900))
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() >= 10 {
                return attempt.error("Demasiadas redirecciones HTTP.");
            }
            let u = attempt.url();
            if u.scheme() != "https" {
                return attempt.error("Redirección de actualización bloqueada (requiere HTTPS).");
            }
            let Some(host) = u.host_str() else {
                return attempt.error("Host inválido en redirección.");
            };
            if is_private_or_blocked_host(host) {
                return attempt.error("Redirección bloqueada hacia dirección privada.");
            }
            attempt.follow()
        }))
        .build()
        .map_err(|e| format!("Error iniciando descarga segura: {e}"))?;

    let _ = fs::create_dir_all(updates_dir);
    let clean_ver = sanitize_filename(&latest_version, "update", 24);
    let dest_path: PathBuf = updates_dir.join(format!("MediaDownloaderUltra_Setup_{clean_ver}.exe"));
    let _ = fs::remove_file(&dest_path);

    let _ = app.emit(
        "update_progress",
        json!({
            "stage": "downloading",
            "percent": 0.0,
            "message": "Conectando con el servidor oficial..."
        }),
    );

    let mut resp = dl_client
        .get(&safe_url)
        .header("User-Agent", format!("MediaDownloaderUltra/{}", current_app_version()))
        .send()
        .await
        .map_err(|e| format!("Error descargando la actualización: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "No se pudo descargar el instalador (HTTP {}).",
            resp.status().as_u16()
        ));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    if total_bytes > MAX_UPDATE_BYTES {
        return Err("El archivo de actualización excede el límite máximo permitido (250 MB).".to_string());
    }

    let mut file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| format!("No se pudo crear archivo temporal de actualización: {e}"))?;

    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut first_two = [0u8; 2];
    let mut first_captured: usize = 0;
    let mut last_emitted_pct: i32 = -1;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Error recibiendo datos de actualización: {e}"))?
    {
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > MAX_UPDATE_BYTES {
            drop(file);
            let _ = fs::remove_file(&dest_path);
            return Err("La descarga superó el límite permitido de 250 MB.".to_string());
        }

        if first_captured < 2 {
            let need = (2 - first_captured).min(chunk.len());
            first_two[first_captured..first_captured + need].copy_from_slice(&chunk[..need]);
            first_captured += need;
        }

        hasher.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Error escribiendo actualización en disco: {e}"))?;

        if total_bytes > 0 {
            let pct = ((downloaded as f64 / total_bytes as f64) * 98.0).min(98.0);
            let rounded = pct as i32;
            if rounded != last_emitted_pct {
                last_emitted_pct = rounded;
                let _ = app.emit(
                    "update_progress",
                    json!({
                        "stage": "downloading",
                        "percent": pct,
                        "downloadedMb": (downloaded as f64) / (1024.0 * 1024.0),
                        "totalMb": (total_bytes as f64) / (1024.0 * 1024.0),
                        "message": format!("Descargando actualización... {rounded}%")
                    }),
                );
            }
        }
    }

    file.flush()
        .await
        .map_err(|e| format!("Error finalizando archivo temporal: {e}"))?;
    drop(file);

    let _ = app.emit(
        "update_progress",
        json!({
            "stage": "verifying",
            "percent": 99.0,
            "message": "Verificando integridad criptográfica SHA-256..."
        }),
    );

    if first_captured < 2 || &first_two != b"MZ" {
        let _ = fs::remove_file(&dest_path);
        return Err("El archivo descargado no es un instalador ejecutable válido de Windows.".to_string());
    }

    let actual_hex = hex::encode(hasher.finalize());
    if !verify_sha256_hex(&actual_hex, &expected_sha256) {
        let _ = fs::remove_file(&dest_path);
        return Err(
            "Verificación SHA-256 fallida: el instalador descargado no coincide con la firma oficial y fue eliminado."
                .to_string(),
        );
    }

    let _ = app.emit(
        "update_progress",
        json!({
            "stage": "installing",
            "percent": 100.0,
            "message": "Instalación verificada. Aplicando actualización y reiniciando..."
        }),
    );

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new(&dest_path)
            .args(["/SILENT", "/CLOSEAPPLICATIONS", "/RESTARTAPPLICATIONS"])
            .spawn()
            .map_err(|e| format!("No se pudo lanzar el instalador de actualización: {e}"))?;
    }

    tokio::time::sleep(std::time::Duration::from_millis(450)).await;
    app.exit(0);
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtDlpUpdateResult {
    pub updated: bool,
    pub previous_version: String,
    pub new_version: String,
    pub message: String,
}

fn parse_ytdlp_sha256_for_asset(sums_body: &str, asset_name: &str) -> Option<String> {
    for line in sums_body.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else {
            continue;
        };
        let Some(name) = parts.next() else {
            continue;
        };
        if name.trim_start_matches('*') == asset_name
            && hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Some(hash.to_lowercase());
        }
    }
    None
}

fn parse_ytdlp_tag_from_url(url: &str) -> Option<String> {
    let trimmed = url.trim();
    if let Some(rest) = trimmed.split("/releases/tag/").nth(1) {
        let tag = rest.split(['/', '?', '#']).next().unwrap_or("").trim();
        if !tag.is_empty() && tag.to_lowercase() != "latest" {
            return Some(tag.to_string());
        }
    }
    if let Some(rest) = trimmed.split("/download/").nth(1) {
        let tag = rest.split(['/', '?', '#']).next().unwrap_or("").trim();
        if !tag.is_empty() && tag.to_lowercase() != "latest" {
            return Some(tag.to_string());
        }
    }
    None
}

async fn resolve_latest_ytdlp_tag() -> Option<String> {
    let no_redirect = Client::builder()
        .redirect(Policy::none())
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .ok()?;
    let resp = no_redirect
        .head("https://github.com/yt-dlp/yt-dlp/releases/latest")
        .header("User-Agent", format!("MediaDownloaderUltra/{}", current_app_version()))
        .send()
        .await
        .ok()?;
    let loc = resp.headers().get("location").and_then(|v| v.to_str().ok())?;
    parse_ytdlp_tag_from_url(loc)
}

async fn read_ytdlp_version(cmd_path: &str) -> String {
    let mut cmd = tokio::process::Command::new(cmd_path);
    configure_hidden_command(&mut cmd);
    cmd.arg("--version")
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    match tokio::time::timeout(std::time::Duration::from_secs(6), cmd.output()).await {
        Ok(Ok(out)) if out.status.success() => String::from_utf8_lossy(&out.stdout).trim().to_string(),
        _ => "desconocida".to_string(),
    }
}

/// Actualiza `yt-dlp.exe` desde GitHub Releases oficial verificando su SHA-256 criptográfico
/// contra `SHA2-256SUMS` oficial. En modo instalado guarda en `%LOCALAPPDATA%\MediaDownloaderUltra\bin\`
/// sin requerir permisos de administrador; en modo portable actualiza `bin/yt-dlp.exe`.
pub async fn update_ytdlp_binary(
    client: &Client,
    config: &AppConfigState,
) -> Result<YtDlpUpdateResult, String> {
    let bins = config.binary_paths();
    let previous_version = read_ytdlp_version(&bins.yt_dlp_cmd).await;

    let asset_name = if cfg!(target_os = "windows") {
        "yt-dlp.exe"
    } else {
        "yt-dlp"
    };
    let sums_url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS";
    let bin_url = format!("https://github.com/yt-dlp/yt-dlp/releases/latest/download/{asset_name}");

    let sums_resp = client
        .get(sums_url)
        .header("User-Agent", format!("MediaDownloaderUltra/{}", current_app_version()))
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("No se pudo consultar la última versión oficial de yt-dlp: {e}"))?;

    if !sums_resp.status().is_success() {
        return Err(format!(
            "GitHub respondió HTTP {} consultando SHA2-256SUMS de yt-dlp.",
            sums_resp.status().as_u16()
        ));
    }

    let final_sums_url = sums_resp.url().to_string();
    let latest_tag = match resolve_latest_ytdlp_tag().await {
        Some(tag) => tag,
        None => parse_ytdlp_tag_from_url(&final_sums_url).unwrap_or_default(),
    };

    let sums_text = sums_resp
        .text()
        .await
        .map_err(|e| format!("Error leyendo SHA2-256SUMS de yt-dlp: {e}"))?;

    let expected_sha = parse_ytdlp_sha256_for_asset(&sums_text, asset_name)
        .ok_or_else(|| format!("No se encontró el hash SHA-256 oficial para {asset_name}."))?;

    if !latest_tag.is_empty() && previous_version == latest_tag {
        return Ok(YtDlpUpdateResult {
            updated: false,
            previous_version: previous_version.clone(),
            new_version: latest_tag.clone(),
            message: format!("Tu motor yt-dlp ya está al día ({latest_tag})."),
        });
    }

    let _ = fs::create_dir_all(&config.user_bin_dir);
    let dest_path = config.user_bin_dir.join(asset_name);
    let tmp_path = config.user_bin_dir.join(format!("{asset_name}.updating.tmp"));
    let _ = fs::remove_file(&tmp_path);

    let mut resp = client
        .get(&bin_url)
        .header("User-Agent", format!("MediaDownloaderUltra/{}", current_app_version()))
        .timeout(std::time::Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| format!("Error descargando {asset_name}: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "No se pudo descargar {asset_name} (HTTP {}).",
            resp.status().as_u16()
        ));
    }

    let mut file = tokio::fs::File::create(&tmp_path)
        .await
        .map_err(|e| format!("Error creando archivo temporal de yt-dlp: {e}"))?;
    let mut hasher = Sha256::new();
    let mut total_written: u64 = 0;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Error leyendo descarga de yt-dlp: {e}"))?
    {
        total_written += chunk.len() as u64;
        if total_written > 60 * 1024 * 1024 {
            drop(file);
            let _ = fs::remove_file(&tmp_path);
            return Err("El binario de yt-dlp excedió el tamaño máximo seguro (60 MB).".to_string());
        }
        hasher.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Error escribiendo yt-dlp temporal: {e}"))?;
    }
    file.flush().await.ok();
    drop(file);

    let actual_sha: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if !verify_sha256_hex(&actual_sha, &expected_sha) {
        let _ = fs::remove_file(&tmp_path);
        return Err(
            "Verificación SHA-256 fallida para yt-dlp.exe. El archivo fue descartado por seguridad."
                .to_string(),
        );
    }

    #[cfg(target_os = "windows")]
    {
        let mut head = [0u8; 2];
        if let Ok(mut f) = fs::File::open(&tmp_path) {
            use std::io::Read;
            let _ = f.read_exact(&mut head);
        }
        if head != [0x4D, 0x5A] {
            let _ = fs::remove_file(&tmp_path);
            return Err("El binario descargado de yt-dlp no es un ejecutable Windows válido.".to_string());
        }
    }

    if dest_path.exists() {
        let backup_path = config.user_bin_dir.join(format!("{asset_name}.bak"));
        let _ = fs::remove_file(&backup_path);
        let _ = fs::rename(&dest_path, &backup_path);
        if let Err(e) = fs::rename(&tmp_path, &dest_path) {
            let _ = fs::rename(&backup_path, &dest_path);
            let _ = fs::remove_file(&tmp_path);
            return Err(format!(
                "No se pudo reemplazar yt-dlp.exe (asegúrate de no tener descargas activas): {e}"
            ));
        }
        let _ = fs::remove_file(&backup_path);
    } else {
        fs::rename(&tmp_path, &dest_path)
            .map_err(|e| format!("No se pudo guardar yt-dlp.exe actualizado: {e}"))?;
    }

    let new_version = read_ytdlp_version(&dest_path.to_string_lossy()).await;
    Ok(YtDlpUpdateResult {
        updated: true,
        previous_version: previous_version.clone(),
        new_version: new_version.clone(),
        message: format!("Motor yt-dlp actualizado ({previous_version} → {new_version})."),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compare_semver() {
        assert!(compare_semver("4.0.1", "4.0.0"));
        assert!(compare_semver("v4.1.0", "4.0.9"));
        assert!(compare_semver("4.0.10", "4.0.2"));
        assert!(compare_semver("5.0.0", "4.9.9"));
        assert!(!compare_semver("4.0.0", "4.0.0"));
        assert!(!compare_semver("3.9.9", "4.0.0"));
        assert!(!compare_semver("invalida", "4.0.0"));
    }

    #[test]
    fn test_trusted_update_url_guard() {
        let repo = "lunysse/MediaDownloaderUltra";
        assert!(is_trusted_update_url_for_repo(
            "https://github.com/lunysse/MediaDownloaderUltra/releases/download/v4.1.0/Setup.exe",
            repo,
            &[]
        )
        .is_ok());
        assert!(is_trusted_update_url_for_repo(
            "https://github.com/lunysse/MediaDownloaderUltra/issues/new",
            repo,
            &[]
        )
        .is_ok());
        assert!(is_trusted_update_url_for_repo(
            "https://objects.githubusercontent.com/github-production-release-asset/setup.exe",
            repo,
            &[]
        )
        .is_ok());
        // Debe rechazar HTTP sin cifrar, otro repo de GitHub, dominio ajeno y localhost
        assert!(is_trusted_update_url_for_repo(
            "http://github.com/lunysse/MediaDownloaderUltra/releases/download/v4.1.0/Setup.exe",
            repo,
            &[]
        )
        .is_err());
        assert!(is_trusted_update_url_for_repo(
            "https://github.com/atacante/fake/releases/download/v4.1.0/Setup.exe",
            repo,
            &[]
        )
        .is_err());
        assert!(is_trusted_update_url_for_repo("https://evil.example.com/Setup.exe", repo, &[]).is_err());
        assert!(is_trusted_update_url_for_repo("https://127.0.0.1/Setup.exe", repo, &[]).is_err());
        // Dominio propio futuro autorizado
        assert!(is_trusted_update_url_for_repo(
            "https://updates.lunysse.com/Setup.exe",
            repo,
            &["updates.lunysse.com"]
        )
        .is_ok());
    }

    #[test]
    fn test_verify_sha256_hex() {
        let valid = "f973cf90e309cf23962d0eeb5ba3c4ce49b5626a324be313ab873915e8f6b62c";
        let upper = "F973CF90E309CF23962D0EEB5BA3C4CE49B5626A324BE313AB873915E8F6B62C";
        let tampered = "0000cf90e309cf23962d0eeb5ba3c4ce49b5626a324be313ab873915e8f6b62c";
        assert!(verify_sha256_hex(valid, upper));
        assert!(!verify_sha256_hex(valid, tampered));
        assert!(!verify_sha256_hex("short", valid));
    }

    #[test]
    fn test_parse_ytdlp_sha256sums_line() {
        let sample = "\
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  yt-dlp_linux
f973cf90e309cf23962d0eeb5ba3c4ce49b5626a324be313ab873915e8f6b62c  yt-dlp.exe
";
        assert_eq!(
            parse_ytdlp_sha256_for_asset(sample, "yt-dlp.exe"),
            Some("f973cf90e309cf23962d0eeb5ba3c4ce49b5626a324be313ab873915e8f6b62c".to_string())
        );
        assert_eq!(parse_ytdlp_sha256_for_asset(sample, "missing.exe"), None);
    }

    #[test]
    fn test_parse_ytdlp_tag_from_url() {
        assert_eq!(
            parse_ytdlp_tag_from_url("https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12"),
            Some("2026.12.12".to_string())
        );
        assert_eq!(
            parse_ytdlp_tag_from_url("https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/SHA2-256SUMS"),
            Some("2026.12.12".to_string())
        );
        assert_eq!(
            parse_ytdlp_tag_from_url("https://release-assets.githubusercontent.com/github-production-release-asset/307260205/abc?jwt=xyz"),
            None
        );
    }
}
