use std::collections::HashMap;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityOption {
    pub value: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub desc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_native: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadJob {
    pub id: String,
    pub title: String,
    pub platform: String,
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quality: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    pub status: String,
    pub percent: f64,
    pub speed: String,
    pub eta: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    pub file_path: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(rename = "type")]
    pub item_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quality: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    pub file_path: String,
    pub file_name: String,
    pub file_size: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyTrack {
    #[serde(default = "default_one")]
    pub index: usize,
    pub name: String,
    pub artist: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_formatted: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<String>,
}

fn default_one() -> usize {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstagramMediaItem {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub index: Option<usize>,
    #[serde(rename = "type")]
    pub media_type: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstagramHighlight {
    pub id: String,
    pub title: String,
    pub cover: String,
    pub media_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct InstagramSession {
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ds_user_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub full_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_pic: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub login_method: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FacebookSession {
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub c_user: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub xs: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub datr: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sb: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FacebookSessionPublic {
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub c_user: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_label: Option<String>,
    pub has_extra_cookies: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FacebookMediaItem {
    pub id: String,
    pub index: usize,
    #[serde(rename = "type")]
    pub media_type: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sd_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_formatted: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TwitterSession {
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auth_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ct0: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TwitterSessionPublic {
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionItem {
    pub id: String,
    pub timestamp: String,
    pub name: String,
    #[serde(default)]
    pub contact: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeDownloadReq {
    pub url: String,
    pub mode: Option<String>,
    pub quality: Option<String>,
    pub audio_format: Option<String>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TikTokDownloadReq {
    pub url: String,
    pub mode: Option<String>,
    pub quality: Option<String>,
    pub audio_format: Option<String>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub direct_media_url: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyDownloadReq {
    pub track: Option<SpotifyTrack>,
    pub tracks: Option<Vec<SpotifyTrack>>,
    pub audio_format: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TwitterDownloadReq {
    pub url: String,
    pub mode: Option<String>,
    pub quality: Option<String>,
    pub audio_format: Option<String>,
    pub as_gif: Option<bool>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub output_dir: Option<String>,
    pub direct_media_url: Option<String>,
    pub quality_urls: Option<HashMap<String, String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FacebookDownloadReq {
    pub url: String,
    pub direct_media_url: Option<String>,
    pub media_type: Option<String>,
    pub mode: Option<String>,
    pub quality: Option<String>,
    pub audio_format: Option<String>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstagramDownloadReq {
    pub url: Option<String>,
    pub media_url: Option<String>,
    pub mode: Option<String>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub media_list: Option<Vec<InstagramMediaItem>>,
    pub anti_ban_mode: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenericDownloadReq {
    pub url: String,
    pub mode: Option<String>,
    pub quality: Option<String>,
    pub audio_format: Option<String>,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub output_dir: Option<String>,
    pub direct_media_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AluneExportReq {
    pub input_path: String,
    pub title: Option<String>,
    pub operation: Option<String>,
    pub video_format: Option<String>,
    pub audio_format: Option<String>,
    pub quality: Option<String>,
    pub fps: Option<String>,
    pub start_sec: Option<f64>,
    pub end_sec: Option<f64>,
    pub output_dir: Option<String>,
}

pub fn normalize_audio_format(raw: Option<&str>) -> String {
    match raw.unwrap_or("mp3").to_lowercase().as_str() {
        "mp3" => "mp3".to_string(),
        "m4a" => "m4a".to_string(),
        "flac" => "flac".to_string(),
        "wav" => "wav".to_string(),
        _ => "mp3".to_string(),
    }
}
