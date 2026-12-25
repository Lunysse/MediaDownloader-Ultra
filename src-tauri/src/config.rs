use std::collections::HashMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

use serde::{Deserialize, Serialize};

use crate::security::sanitize_path;

pub const VALID_PLATFORMS: &[&str] = &[
    "youtube",
    "tiktok",
    "spotify",
    "twitter",
    "facebook",
    "instagram",
    "generic",
    "gif",
    "alune",
];

pub fn default_platform_subfolder(platform: &str) -> &'static str {
    match platform.trim().to_lowercase().as_str() {
        "youtube" => "YouTube",
        "tiktok" => "TikTok",
        "spotify" => "Spotify",
        "twitter" => "X (Twitter)",
        "facebook" => "Facebook",
        "instagram" => "Instagram",
        "generic" => "Web Universal",
        "gif" => "GIFs",
        "alune" => "Alune Studio",
        _ => "Otros",
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedConfig {
    pub download_dir: String,
    #[serde(default)]
    pub platform_dirs: HashMap<String, String>,
}

#[derive(Debug, Clone)]
pub struct BinaryPaths {
    pub yt_dlp_cmd: String,
    pub ffmpeg_cmd: String,
    pub ffprobe_cmd: String,
    pub deno_cmd: Option<String>,
    pub bin_dir: PathBuf,
    pub has_local_ffmpeg: bool,
}

pub struct AppConfigState {
    pub project_root: PathBuf,
    pub is_portable: bool,
    pub default_download_dir: PathBuf,
    pub data_dir: PathBuf,
    pub user_bin_dir: PathBuf,
    pub temp_dir: PathBuf,
    pub updates_dir: PathBuf,
    pub upload_temp_dir: PathBuf,
    pub suggestions_file: PathBuf,
    pub ig_session_file: PathBuf,
    pub fb_session_file: PathBuf,
    pub x_session_file: PathBuf,
    pub config_file: PathBuf,
    pub history_file: PathBuf,
    pub current_download_dir: RwLock<PathBuf>,
    pub platform_dirs: RwLock<HashMap<String, PathBuf>>,
}

fn resolve_user_local_app_dir() -> PathBuf {
    if let Some(dir) = dirs::data_local_dir() {
        return dir.join("MediaDownloaderUltra");
    }
    if let Ok(local_app_data) = env::var("LOCALAPPDATA") {
        if !local_app_data.trim().is_empty() {
            return PathBuf::from(local_app_data).join("MediaDownloaderUltra");
        }
    }
    env::temp_dir().join("MediaDownloaderUltra")
}

fn resolve_user_downloads_dir(fallback_root: &Path) -> PathBuf {
    // Usa SHGetKnownFolderPath(FOLDERID_Downloads) en Windows (soporta OneDrive y discos personalizados)
    if let Some(dl) = dirs::download_dir() {
        return dl.join("MediaDownloaderUltra");
    }
    if let Ok(home) = env::var("USERPROFILE").or_else(|_| env::var("HOME")) {
        if !home.trim().is_empty() {
            return PathBuf::from(home)
                .join("Downloads")
                .join("MediaDownloaderUltra");
        }
    }
    fallback_root.join("downloads")
}

impl AppConfigState {
    pub fn load() -> Self {
        let has_app_root_env = env::var("APP_ROOT").is_ok();
        let project_root = if let Ok(root) = env::var("APP_ROOT") {
            PathBuf::from(root)
        } else if let Ok(exe) = env::current_exe() {
            let exe_dir = exe.parent().unwrap_or_else(|| Path::new(".")).to_path_buf();
            if exe_dir.join("bin").exists() || exe_dir.join("downloads").exists() {
                exe_dir
            } else {
                let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
                if cwd.join("bin").exists() {
                    cwd
                } else if cwd.parent().map(|p| p.join("bin").exists()).unwrap_or(false) {
                    cwd.parent().unwrap().to_path_buf()
                } else {
                    exe_dir
                }
            }
        } else {
            env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
        };

        // Modo Dual: Portable (portable.flag, APP_ROOT o workspace local) vs. Instalado (Program Files / AppData)
        let is_portable = has_app_root_env
            || project_root.join("portable.flag").exists()
            || project_root.join("src-tauri").exists();

        let (default_download_dir, data_dir, user_bin_dir, temp_dir, config_file, history_file) = if is_portable {
            let dl_dir = env::var("DOWNLOAD_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|_| project_root.join("downloads"));
            let data = project_root.join("data");
            let ubin = project_root.join("bin");
            let tmp = dl_dir.join(".temp");
            let cfg = dl_dir.join("config.json");
            let hist = dl_dir.join("history.json");
            (dl_dir, data, ubin, tmp, cfg, hist)
        } else {
            let app_local = resolve_user_local_app_dir();
            let dl_dir = env::var("DOWNLOAD_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|_| resolve_user_downloads_dir(&app_local));
            let data = app_local.join("data");
            let ubin = app_local.join("bin");
            let tmp = app_local.join("temp");
            let cfg = data.join("config.json");
            let hist = data.join("history.json");
            (dl_dir, data, ubin, tmp, cfg, hist)
        };

        let upload_temp_dir = temp_dir.join("uploads");
        let updates_dir = temp_dir.join("updates");
        let suggestions_file = data_dir.join("suggestions.json");
        let ig_session_file = data_dir.join("instagram_session.json");
        let fb_session_file = data_dir.join("facebook_session.json");
        let x_session_file = data_dir.join("twitter_session.json");

        let _ = fs::create_dir_all(&default_download_dir);
        let _ = fs::create_dir_all(&upload_temp_dir);
        let _ = fs::create_dir_all(&data_dir);

        let mut initial_download_dir = default_download_dir.clone();
        let mut initial_platform_dirs: HashMap<String, PathBuf> = HashMap::new();
        if config_file.exists() {
            if let Ok(raw) = fs::read_to_string(&config_file) {
                if let Ok(parsed) = serde_json::from_str::<PersistedConfig>(&raw) {
                    if let Ok(clean) = sanitize_path(&parsed.download_dir, &default_download_dir) {
                        initial_download_dir = clean;
                    }
                    for (plat, dir_str) in parsed.platform_dirs {
                        let key = plat.trim().to_lowercase();
                        if VALID_PLATFORMS.contains(&key.as_str()) && !dir_str.trim().is_empty() {
                            if let Ok(clean) = sanitize_path(&dir_str, &default_download_dir) {
                                initial_platform_dirs.insert(key, clean);
                            }
                        }
                    }
                }
            }
        }

        // Asegurar subcarpetas independientes por plataforma para que nada se mezcle
        for &plat in VALID_PLATFORMS {
            let p_dir = initial_platform_dirs
                .get(plat)
                .cloned()
                .unwrap_or_else(|| initial_download_dir.join(default_platform_subfolder(plat)));
            let _ = fs::create_dir_all(&p_dir);
        }

        Self {
            project_root,
            is_portable,
            default_download_dir,
            data_dir,
            user_bin_dir,
            temp_dir,
            updates_dir,
            upload_temp_dir,
            suggestions_file,
            ig_session_file,
            fb_session_file,
            x_session_file,
            config_file,
            history_file,
            current_download_dir: RwLock::new(initial_download_dir),
            platform_dirs: RwLock::new(initial_platform_dirs),
        }
    }

    pub fn get_download_dir(&self) -> PathBuf {
        self.current_download_dir
            .read()
            .map(|g| g.clone())
            .unwrap_or_else(|_| self.default_download_dir.clone())
    }

    pub fn default_platform_dir(&self, platform: &str) -> PathBuf {
        self.get_download_dir()
            .join(default_platform_subfolder(platform))
    }

    pub fn get_platform_dir(&self, platform: &str) -> PathBuf {
        let key = platform.trim().to_lowercase();
        if let Ok(guard) = self.platform_dirs.read() {
            if let Some(p) = guard.get(&key) {
                return p.clone();
            }
        }
        if VALID_PLATFORMS.contains(&key.as_str()) {
            self.default_platform_dir(&key)
        } else {
            self.get_download_dir()
        }
    }

    /// Devuelve el mapa completo con la carpeta efectiva independiente de cada uno de los 8 menús.
    pub fn get_platform_dirs_map(&self) -> HashMap<String, String> {
        let mut map = HashMap::with_capacity(VALID_PLATFORMS.len());
        for &plat in VALID_PLATFORMS {
            map.insert(
                plat.to_string(),
                self.get_platform_dir(plat).to_string_lossy().to_string(),
            );
        }
        map
    }

    /// Devuelve únicamente las rutas personalizadas explícitamente elegidas por el usuario.
    pub fn get_custom_platform_dirs_map(&self) -> HashMap<String, String> {
        self.platform_dirs
            .read()
            .map(|g| {
                g.iter()
                    .map(|(k, v)| (k.clone(), v.to_string_lossy().to_string()))
                    .collect()
            })
            .unwrap_or_default()
    }

    fn persist_config(&self) {
        let persisted = PersistedConfig {
            download_dir: self.get_download_dir().to_string_lossy().to_string(),
            platform_dirs: self.get_custom_platform_dirs_map(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&persisted) {
            if let Some(parent) = self.config_file.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::write(&self.config_file, json);
        }
    }

    pub fn set_download_dir(&self, new_dir: PathBuf) -> Result<(), String> {
        fs::create_dir_all(&new_dir).map_err(|e| format!("No se pudo crear carpeta: {e}"))?;
        if let Ok(mut guard) = self.current_download_dir.write() {
            *guard = new_dir;
        }
        for &plat in VALID_PLATFORMS {
            let _ = fs::create_dir_all(self.get_platform_dir(plat));
        }
        self.persist_config();
        Ok(())
    }

    pub fn set_platform_dir(
        &self,
        platform: &str,
        new_dir: Option<PathBuf>,
    ) -> Result<HashMap<String, String>, String> {
        let key = platform.trim().to_lowercase();
        if !VALID_PLATFORMS.contains(&key.as_str()) {
            return Err(format!("Plataforma desconocida: {platform}"));
        }
        if let Some(dir) = new_dir {
            fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear carpeta: {e}"))?;
            if let Ok(mut guard) = self.platform_dirs.write() {
                guard.insert(key, dir);
            }
        } else {
            if let Ok(mut guard) = self.platform_dirs.write() {
                guard.remove(&key);
            }
            let _ = fs::create_dir_all(self.default_platform_dir(&key));
        }
        self.persist_config();
        Ok(self.get_platform_dirs_map())
    }

    pub fn allowed_media_dirs(&self) -> Vec<PathBuf> {
        let mut dirs = vec![self.default_download_dir.clone(), self.get_download_dir()];
        for &plat in VALID_PLATFORMS {
            let p = self.get_platform_dir(plat);
            if !dirs.contains(&p) {
                dirs.push(p);
            }
            let def_p = self.default_platform_dir(plat);
            if !dirs.contains(&def_p) {
                dirs.push(def_p);
            }
        }
        if let Ok(guard) = self.platform_dirs.read() {
            for p in guard.values() {
                if !dirs.contains(p) {
                    dirs.push(p.clone());
                }
            }
        }
        dirs
    }

    pub fn binary_paths(&self) -> BinaryPaths {
        let bin_dir = self.project_root.join("bin");
        let is_win = cfg!(target_os = "windows");
        let yt_bin_name = if is_win { "yt-dlp.exe" } else { "yt-dlp" };
        let user_yt = self.user_bin_dir.join(yt_bin_name);
        let local_yt = bin_dir.join(yt_bin_name);
        let yt_dlp_cmd = if user_yt.exists() {
            user_yt.to_string_lossy().to_string()
        } else if local_yt.exists() {
            local_yt.to_string_lossy().to_string()
        } else {
            "yt-dlp".to_string()
        };

        let local_ff = bin_dir.join(if is_win { "ffmpeg.exe" } else { "ffmpeg" });
        let has_local_ffmpeg = local_ff.exists();
        let ffmpeg_cmd = if has_local_ffmpeg {
            local_ff.to_string_lossy().to_string()
        } else {
            "ffmpeg".to_string()
        };

        let local_probe = bin_dir.join(if is_win { "ffprobe.exe" } else { "ffprobe" });
        let ffprobe_cmd = if local_probe.exists() {
            local_probe.to_string_lossy().to_string()
        } else {
            "ffprobe".to_string()
        };

        let deno_bin_name = if is_win { "deno.exe" } else { "deno" };
        let user_deno = self.user_bin_dir.join(deno_bin_name);
        let local_deno = bin_dir.join(deno_bin_name);
        let deno_cmd = if user_deno.exists() {
            Some(user_deno.to_string_lossy().to_string())
        } else if local_deno.exists() {
            Some(local_deno.to_string_lossy().to_string())
        } else {
            None
        };

        BinaryPaths {
            yt_dlp_cmd,
            ffmpeg_cmd,
            ffprobe_cmd,
            deno_cmd,
            bin_dir,
            has_local_ffmpeg,
        }
    }

    pub fn get_admin_key(&self) -> Option<String> {
        env::var("ADMIN_KEY")
            .ok()
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_each_platform_has_distinct_default_subfolder() {
        let mut seen = std::collections::HashSet::new();
        for &plat in VALID_PLATFORMS {
            let sub = default_platform_subfolder(plat);
            assert!(!sub.is_empty(), "Subfolder must not be empty for {plat}");
            assert!(
                seen.insert(sub.to_lowercase()),
                "Duplicate default subfolder '{sub}' for {plat}"
            );
        }
        assert_eq!(seen.len(), VALID_PLATFORMS.len());
    }
}
