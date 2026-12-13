use std::fs::File;
use std::io::Read;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Component, Path, PathBuf};
use regex::Regex;
use reqwest::redirect::Policy;
use reqwest::Client;
use url::Url;

pub const SAFE_MEDIA_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "webm", "mov", "m4v", "avi", "ts",
    "mp3", "m4a", "aac", "flac", "wav", "ogg", "opus",
    "gif", "jpg", "jpeg", "png", "webp", "avif",
];

pub const SAFE_UPLOAD_VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "webm", "mov", "m4v", "avi", "flv", "ts",
];

const ALLOWED_DOMAINS: &[&str] = &[
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
    "open.spotify.com",
    "spotify.com",
    "tiktok.com",
    "www.tiktok.com",
    "m.tiktok.com",
    "vm.tiktok.com",
    "vt.tiktok.com",
    "twitter.com",
    "www.twitter.com",
    "mobile.twitter.com",
    "x.com",
    "www.x.com",
    "mobile.x.com",
    "t.co",
    "fxtwitter.com",
    "www.fxtwitter.com",
    "vxtwitter.com",
    "www.vxtwitter.com",
    "fixupx.com",
    "www.fixupx.com",
    "facebook.com",
    "www.facebook.com",
    "m.facebook.com",
    "web.facebook.com",
    "fb.watch",
    "fb.com",
    "instagram.com",
    "www.instagram.com",
    "m.instagram.com",
    "cdninstagram.com",
    "fbcdn.net",
];

const TRACKING_PARAMS: &[&str] = &[
    "si",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "feature",
    "app",
    "is_from_webapp",
    "sender_device",
];

fn is_blocked_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 0
        || a == 10
        || a == 127
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 100 && (64..=127).contains(&b))
        || a >= 224
}

fn is_blocked_ipv6(ip: Ipv6Addr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() {
        return true;
    }
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_blocked_ipv4(v4);
    }
    let seg0 = ip.segments()[0];
    (seg0 & 0xfe00) == 0xfc00 || (seg0 & 0xffc0) == 0xfe80
}

pub fn is_private_or_blocked_host(raw_host: &str) -> bool {
    let host = raw_host
        .trim()
        .to_lowercase()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();

    if host.is_empty()
        || host == "localhost"
        || host == "0.0.0.0"
        || host == "::1"
        || host == "::"
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.ends_with(".localhost")
        || host == "metadata.google.internal"
    {
        return true;
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => is_blocked_ipv4(v4),
            IpAddr::V6(v6) => is_blocked_ipv6(v6),
        };
    }

    false
}

pub fn sanitize_url(raw: &str) -> String {
    let trimmed = raw.trim();
    let Ok(mut parsed) = Url::parse(trimmed) else {
        return trimmed.to_string();
    };

    let mut pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();

    let has_rd_list = pairs
        .iter()
        .any(|(k, v)| k == "list" && v.starts_with("RD"));

    pairs.retain(|(k, _)| {
        if TRACKING_PARAMS.contains(&k.as_str()) {
            return false;
        }
        if has_rd_list && (k == "list" || k == "index") {
            return false;
        }
        true
    });

    if pairs.is_empty() {
        parsed.set_query(None);
    } else {
        let mut ser = parsed.query_pairs_mut();
        ser.clear();
        for (k, v) in pairs {
            ser.append_pair(&k, &v);
        }
    }

    parsed.to_string()
}

pub fn validate_url(raw: &str, allow_any_domain: bool) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("La URL no puede estar vacía.".to_string());
    }
    if trimmed.starts_with('-') {
        return Err("Entrada inválida: intento de inyección de argumentos detectado.".to_string());
    }
    let has_dangerous = trimmed
        .chars()
        .any(|c| matches!(c, ';' | '|' | '`' | '$' | '<' | '>'));
    let has_amp_outside_http =
        trimmed.contains('&') && !trimmed.starts_with("http://") && !trimmed.starts_with("https://");
    if has_dangerous || has_amp_outside_http {
        return Err("Entrada inválida: contiene caracteres de shell no permitidos.".to_string());
    }

    let user_re = Regex::new(r"^[a-zA-Z0-9._]{1,30}$").unwrap();
    let to_parse = if let Some(rest) = trimmed.strip_prefix('@') {
        let clean: String = rest
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_')
            .collect();
        format!("https://www.instagram.com/{clean}/")
    } else if !trimmed.contains('/') && !trimmed.contains(':') && user_re.is_match(trimmed) {
        format!("https://www.instagram.com/{trimmed}/")
    } else {
        trimmed.to_string()
    };

    let parsed = Url::parse(&to_parse).map_err(|_| "El formato de la URL no es válido.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Protocolo no permitido. Solo se aceptan enlaces HTTPS o HTTP.".to_string());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "La URL no contiene un dominio válido.".to_string())?
        .to_lowercase();

    if is_private_or_blocked_host(&host) {
        return Err("Acceso a direcciones locales o privadas denegado (SSRF Guard).".to_string());
    }

    if !allow_any_domain {
        let allowed = ALLOWED_DOMAINS
            .iter()
            .any(|d| host == *d || host.ends_with(&format!(".{d}")));
        if !allowed {
            return Err(
                "Dominio no autorizado para esta pestaña. Utiliza Web Universal para cualquier página pública."
                    .to_string(),
            );
        }
    }

    Ok(sanitize_url(&to_parse))
}

fn normalize_lexical(path: &Path) -> PathBuf {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(path)
    };

    let mut out = PathBuf::new();
    for comp in abs.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

pub fn sanitize_path(user_path: &str, default_base: &Path) -> Result<PathBuf, String> {
    let trimmed = user_path.trim();
    if trimmed.is_empty() {
        return Ok(default_base.to_path_buf());
    }
    let resolved = normalize_lexical(Path::new(trimmed));
    let lower = resolved.to_string_lossy().to_lowercase();

    let protected = [
        "c:\\windows",
        "c:\\program files",
        "c:\\program files (x86)",
        "/etc",
        "/usr",
        "/bin",
        "/sbin",
        "/proc",
        "/sys",
        "/root",
    ];
    for p in protected {
        if lower == p || lower.starts_with(&format!("{p}\\")) || lower.starts_with(&format!("{p}/")) {
            return Err(format!(
                "Acceso denegado: no está permitido guardar en directorios del sistema ({p})."
            ));
        }
    }
    Ok(resolved)
}

pub fn is_path_inside_dirs(target: &Path, allowed_dirs: &[PathBuf]) -> bool {
    let target_norm = normalize_lexical(target);
    let target_cmp = if cfg!(target_os = "windows") {
        target_norm.to_string_lossy().to_lowercase()
    } else {
        target_norm.to_string_lossy().to_string()
    };

    allowed_dirs.iter().any(|base| {
        let base_norm = normalize_lexical(base);
        let base_cmp = if cfg!(target_os = "windows") {
            base_norm.to_string_lossy().to_lowercase()
        } else {
            base_norm.to_string_lossy().to_string()
        };
        if target_cmp == base_cmp {
            return true;
        }
        let sep = std::path::MAIN_SEPARATOR;
        let prefix = if base_cmp.ends_with(sep) {
            base_cmp
        } else {
            format!("{base_cmp}{sep}")
        };
        target_cmp.starts_with(&prefix)
    })
}

/// Construye un cliente HTTP `reqwest` con protección SSRF en cada salto de redirección (máx. 10 saltos).
pub fn build_safe_http_client() -> Client {
    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            return attempt.error("Demasiadas redirecciones HTTP.");
        }
        let url = attempt.url();
        if url.scheme() != "http" && url.scheme() != "https" {
            return attempt.error("Redirección bloqueada: protocolo no permitido.");
        }
        let Some(host) = url.host_str() else {
            return attempt.error("Redirección bloqueada: host inválido.");
        };
        if is_private_or_blocked_host(host) {
            return attempt.error("Redirección bloqueada hacia dirección privada/local (SSRF Guard).");
        }
        attempt.follow()
    });

    Client::builder()
        .local_address(IpAddr::V4(Ipv4Addr::UNSPECIFIED))
        .connect_timeout(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(20))
        .redirect(redirect_policy)
        .build()
        .expect("Error creando cliente HTTP seguro reqwest")
}

/// Verifica si los bytes iniciales corresponden a un ejecutable, instalador o script peligroso.
pub fn is_dangerous_magic_bytes(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 2 && &bytes[0..2] == b"MZ" {
        return Some("Ejecutable PE de Windows (EXE/DLL/SCR)");
    }
    if bytes.len() >= 4 {
        let sig4 = &bytes[0..4];
        if sig4 == b"\x7FELF" {
            return Some("Ejecutable binario ELF");
        }
        if matches!(
            sig4,
            [0xFE, 0xED, 0xFA, 0xCE]
                | [0xFE, 0xED, 0xFA, 0xCF]
                | [0xCE, 0xFA, 0xED, 0xFE]
                | [0xCF, 0xFA, 0xED, 0xFE]
                | [0xCA, 0xFE, 0xBA, 0xBE]
        ) {
            return Some("Ejecutable Mach-O / Java Class");
        }
    }
    if bytes.len() >= 8 && &bytes[0..8] == b"\x4C\x00\x00\x00\x01\x14\x02\x00" {
        return Some("Acceso directo malicioso de Windows (.LNK)");
    }
    if bytes.len() >= 8 && &bytes[0..8] == b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1" {
        return Some("Instalador o documento binario OLE/MSI");
    }

    // Revisar cabeceras de texto/script malicioso (ignorando BOM UTF-8 y espacios iniciales)
    let without_bom = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let prefix_len = without_bom.len().min(256);
    if let Ok(head) = std::str::from_utf8(&without_bom[..prefix_len]) {
        let low = head.trim_start().to_lowercase();
        let bad_prefixes = [
            "<!doctype",
            "<html",
            "<script",
            "<?php",
            "@echo",
            "powershell",
            "#!/",
            "wscript",
            "cscript",
            "mshta",
            "certutil",
            "regedit4",
            "windows registry editor",
        ];
        for p in bad_prefixes {
            if low.starts_with(p) {
                return Some("Archivo HTML o script ejecutable no multimedia");
            }
        }
    }
    None
}

fn is_valid_image_magic(bytes: &[u8]) -> bool {
    if bytes.len() < 4 {
        return false;
    }
    // JPEG
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return true;
    }
    // PNG
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return true;
    }
    // GIF87a / GIF89a
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return true;
    }
    // WebP (RIFF....WEBP)
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return true;
    }
    // AVIF / HEIC (....ftyp)
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        return true;
    }
    // BMP
    if bytes.starts_with(b"BM") {
        return true;
    }
    false
}

/// Valida un buffer descargado en memoria contra firmas de malware y opcionalmente cabecera de imagen.
pub fn verify_safe_media_bytes(bytes: &[u8], expected_image: bool) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("El contenido descargado está vacío.".to_string());
    }
    if let Some(reason) = is_dangerous_magic_bytes(bytes) {
        return Err(format!("Descarga bloqueada por seguridad anti-malware: {reason}."));
    }
    if expected_image && !is_valid_image_magic(bytes) {
        return Err("El archivo recibido no corresponde a una imagen válida.".to_string());
    }
    Ok(())
}

/// Verifica extensión permitida y firma real (magic bytes) de un archivo local.
/// Si detecta un ejecutable o tipo no permitido, elimina el archivo del disco si `delete_if_unsafe` es true.
pub fn verify_safe_media_file(
    path: &Path,
    allow_zip: bool,
    delete_if_unsafe: bool,
) -> Result<(), String> {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    let ext_ok = SAFE_MEDIA_EXTENSIONS.contains(&ext.as_str()) || (allow_zip && ext == "zip");
    if !ext_ok {
        if delete_if_unsafe {
            let _ = std::fs::remove_file(path);
        }
        return Err(format!(
            "Archivo bloqueado por seguridad: extensión '.{ext}' no permitida."
        ));
    }

    let mut file = File::open(path).map_err(|e| format!("No se pudo inspeccionar archivo: {e}"))?;
    let mut header = [0u8; 512];
    let n = file
        .read(&mut header)
        .map_err(|e| format!("Error leyendo cabecera del archivo: {e}"))?;
    if n == 0 {
        if delete_if_unsafe {
            let _ = std::fs::remove_file(path);
        }
        return Err("El archivo descargado está vacío.".to_string());
    }

    if let Some(reason) = is_dangerous_magic_bytes(&header[..n]) {
        if delete_if_unsafe {
            let _ = std::fs::remove_file(path);
        }
        return Err(format!(
            "Archivo bloqueado y eliminado por seguridad anti-malware: {reason}."
        ));
    }

    Ok(())
}

/// Valida estrictamente el formato de tiempo para FFmpeg `-ss` (evita inyección de argumentos).
pub fn validate_ffmpeg_timestamp(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok("00:00:00".to_string());
    }
    let re = Regex::new(r"^(?:\d{1,2}:\d{2}:\d{2}|\d{1,2}:\d{2}|\d{1,5})(?:\.\d{1,3})?$").unwrap();
    if re.is_match(trimmed) {
        Ok(trimmed.to_string())
    } else {
        Err("Tiempo de inicio inválido. Usa formato HH:MM:SS (ej. 00:00:05).".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ssrf_and_tiktok_domains() {
        assert!(validate_url("https://www.tiktok.com/@user/video/123456789?is_from_webapp=1", false).is_ok());
        assert!(validate_url("https://vm.tiktok.com/ZM8abc123/", false).is_ok());
        assert!(validate_url("http://169.254.169.254/latest/meta-data/", true).is_err());
        assert!(validate_url("http://[::ffff:127.0.0.1]/", true).is_err());
    }

    #[test]
    fn test_path_traversal_guard() {
        let base = vec![PathBuf::from("C:\\App\\downloads")];
        assert!(is_path_inside_dirs(Path::new("C:\\App\\downloads\\tik.mp4"), &base));
        assert!(!is_path_inside_dirs(Path::new("C:\\App\\downloads\\..\\secret.txt"), &base));
    }

    #[test]
    fn test_anti_malware_magic_bytes() {
        // Ejecutable Windows camuflado
        assert!(is_dangerous_magic_bytes(b"MZ\x90\x00\x03\x00").is_some());
        // ELF Linux
        assert!(is_dangerous_magic_bytes(b"\x7FELF\x02\x01").is_some());
        // LNK Windows Shortcut
        assert!(is_dangerous_magic_bytes(b"\x4C\x00\x00\x00\x01\x14\x02\x00").is_some());
        // Script HTML/Batch/PowerShell
        assert!(is_dangerous_magic_bytes(b"<!DOCTYPE html><script>alert(1)</script>").is_some());
        assert!(is_dangerous_magic_bytes(b"@echo off\r\ndel *.*").is_some());
        assert!(is_dangerous_magic_bytes(b"powershell -enc AAA").is_some());

        // MP4 y JPEG válidos deben pasar sin problemas
        assert!(is_dangerous_magic_bytes(b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00").is_none());
        assert!(verify_safe_media_bytes(b"\xFF\xD8\xFF\xE0\x00\x10JFIF", true).is_ok());
        assert!(verify_safe_media_bytes(b"MZ\x90\x00fakejpg", true).is_err());
    }

    #[test]
    fn test_anti_malware_file_quarantine_delete() {
        let tmp = std::env::temp_dir().join("ytdl_test_fake_video.mp4");
        std::fs::write(&tmp, b"MZ\x90\x00\x03\x00fake_virus").unwrap();
        assert!(verify_safe_media_file(&tmp, false, true).is_err());
        assert!(!tmp.exists(), "El ejecutable camuflado debió eliminarse automáticamente");
    }

    #[test]
    fn test_validate_ffmpeg_timestamp() {
        assert_eq!(validate_ffmpeg_timestamp("00:01:25").unwrap(), "00:01:25");
        assert_eq!(validate_ffmpeg_timestamp("12.5").unwrap(), "12.5");
        assert!(validate_ffmpeg_timestamp("-filter_complex evil").is_err());
        assert!(validate_ffmpeg_timestamp("00:00:00; calc.exe").is_err());
    }
}
