use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use chrono::Utc;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::sync::{watch, Semaphore};

use crate::config::AppConfigState;
use crate::models::{DownloadJob, HistoryItem};

const MAX_JOBS_IN_MEMORY: usize = 100;

pub struct DownloadManager {
    pub config: Arc<AppConfigState>,
    jobs: RwLock<Vec<DownloadJob>>,
    cancels: Mutex<HashMap<String, watch::Sender<bool>>>,
    history: RwLock<Vec<HistoryItem>>,
    app_handle: RwLock<Option<AppHandle>>,
    job_counter: AtomicUsize,
    max_concurrent: AtomicUsize,
}

impl DownloadManager {
    pub fn new(config: Arc<AppConfigState>) -> Self {
        let history_path = &config.history_file;
        let initial_history = if history_path.exists() {
            fs::read_to_string(history_path)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<HistoryItem>>(&raw).ok())
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        Self {
            config,
            jobs: RwLock::new(Vec::new()),
            cancels: Mutex::new(HashMap::new()),
            history: RwLock::new(initial_history),
            app_handle: RwLock::new(None),
            job_counter: AtomicUsize::new(1),
            max_concurrent: AtomicUsize::new(2),
        }
    }

    pub fn attach_app_handle(&self, handle: AppHandle) {
        if let Ok(mut guard) = self.app_handle.write() {
            *guard = Some(handle);
        }
    }

    fn emit_event(&self, event: &str, payload: Value) {
        if let Ok(guard) = self.app_handle.read() {
            if let Some(ref app) = *guard {
                let _ = app.emit(event, payload);
            }
        }
    }

    pub fn max_concurrent(&self) -> usize {
        self.max_concurrent.load(Ordering::Relaxed)
    }

    pub fn set_max_concurrent(&self, limit: usize) -> usize {
        let clamped = limit.clamp(1, 3);
        self.max_concurrent.store(clamped, Ordering::Relaxed);
        self.emit_event("config_updated", json!({ "maxConcurrent": clamped }));
        clamped
    }

    pub fn history(&self) -> Vec<HistoryItem> {
        self.history.read().map(|h| h.clone()).unwrap_or_default()
    }

    pub fn jobs(&self) -> Vec<DownloadJob> {
        self.jobs.read().map(|j| j.clone()).unwrap_or_default()
    }

    pub fn is_in_history(&self, target: &Path) -> bool {
        let target_str = target.to_string_lossy().to_lowercase();
        self.history
            .read()
            .map(|h| {
                h.iter()
                    .any(|item| Path::new(&item.file_path).to_string_lossy().to_lowercase() == target_str)
            })
            .unwrap_or(false)
    }

    fn save_history(&self, list: &[HistoryItem]) {
        let path = &self.config.history_file;
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let trimmed = if list.len() > 50 { &list[..50] } else { list };
        if let Ok(json) = serde_json::to_string_pretty(trimmed) {
            let _ = fs::write(path, json);
        }
    }

    pub fn add_to_history(&self, item: HistoryItem) {
        if item.file_path.is_empty() || !Path::new(&item.file_path).exists() {
            return;
        }
        let updated = {
            let mut guard = self.history.write().unwrap();
            guard.insert(0, item);
            if guard.len() > 50 {
                guard.truncate(50);
            }
            self.save_history(&guard);
            guard.clone()
        };
        self.emit_event("history_updated", json!({ "history": updated }));
    }

    pub fn clear_history(&self) -> Value {
        {
            let mut guard = self.history.write().unwrap();
            guard.clear();
            self.save_history(&guard);
        }
        self.emit_event("history_updated", json!({ "history": [] }));
        json!({ "success": true, "count": 0 })
    }

    pub fn delete_history_item(&self, id: &str) -> Value {
        let (updated, remaining) = {
            let mut guard = self.history.write().unwrap();
            guard.retain(|h| h.id != id);
            self.save_history(&guard);
            (guard.clone(), guard.len())
        };
        self.emit_event("history_updated", json!({ "history": updated }));
        json!({ "success": true, "remaining": remaining })
    }

    pub fn create_job(
        &self,
        title: String,
        platform: &str,
        mode: &str,
        quality: Option<String>,
        format: Option<String>,
        cover: Option<String>,
    ) -> (DownloadJob, watch::Receiver<bool>) {
        let seq = self.job_counter.fetch_add(1, Ordering::Relaxed);
        let id = format!("job_{}_{}", Utc::now().timestamp_millis(), seq);
        let job = DownloadJob {
            id: id.clone(),
            title,
            platform: platform.to_string(),
            mode: mode.to_string(),
            quality,
            format,
            cover,
            status: "starting".to_string(),
            percent: 0.0,
            speed: "0 KB/s".to_string(),
            eta: "--:--".to_string(),
            message: Some("Preparando descarga...".to_string()),
            file_path: None,
            error: None,
        };

        let (cancel_tx, cancel_rx) = watch::channel(false);
        if let Ok(mut cancels) = self.cancels.lock() {
            cancels.insert(id.clone(), cancel_tx);
        }

        {
            let mut guard = self.jobs.write().unwrap();
            guard.insert(0, job.clone());
            if guard.len() > MAX_JOBS_IN_MEMORY {
                guard.retain(|j| {
                    !matches!(j.status.as_str(), "completed" | "cancelled" | "error")
                });
            }
        }

        self.emit_event("job_created", json!({ "job": job }));
        (job, cancel_rx)
    }

    pub fn update_job<F: FnOnce(&mut DownloadJob)>(&self, job_id: &str, updater: F) {
        let updated = {
            let mut guard = self.jobs.write().unwrap();
            if let Some(job) = guard.iter_mut().find(|j| j.id == job_id) {
                updater(job);
                Some(job.clone())
            } else {
                None
            }
        };
        if let Some(job) = updated {
            self.emit_event("job_progress", json!({ "job": job }));
        }
    }

    pub fn finish_cancel_handle(&self, job_id: &str) {
        if let Ok(mut cancels) = self.cancels.lock() {
            cancels.remove(job_id);
        }
    }

    pub fn cancel_job(&self, job_id: &str) -> bool {
        let found = if let Ok(mut cancels) = self.cancels.lock() {
            if let Some(tx) = cancels.remove(job_id) {
                let _ = tx.send(true);
                true
            } else {
                false
            }
        } else {
            false
        };

        if found {
            self.update_job(job_id, |job| {
                job.status = "cancelled".to_string();
                job.percent = 0.0;
                job.message = Some("Descarga cancelada.".to_string());
            });
            return true;
        }
        false
    }

    pub fn file_size_label(path: &Path) -> String {
        fs::metadata(path)
            .map(|m| format!("{:.1} MB", (m.len() as f64) / (1024.0 * 1024.0)))
            .unwrap_or_else(|_| "N/A".to_string())
    }

    pub fn build_history_item(
        title: String,
        artist: Option<String>,
        item_type: &str,
        quality: Option<String>,
        format: Option<String>,
        file_path: PathBuf,
        cover: Option<String>,
    ) -> HistoryItem {
        let file_name = file_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "archivo".to_string());
        let file_size = Self::file_size_label(&file_path);

        HistoryItem {
            id: format!("hist_{}", Utc::now().timestamp_millis()),
            title,
            artist,
            item_type: item_type.to_string(),
            quality,
            format,
            file_path: file_path.to_string_lossy().to_string(),
            file_name,
            file_size,
            cover,
            timestamp: Utc::now().to_rfc3339(),
        }
    }

    pub fn batch_semaphore(&self) -> Arc<Semaphore> {
        Arc::new(Semaphore::new(self.max_concurrent()))
    }
}
