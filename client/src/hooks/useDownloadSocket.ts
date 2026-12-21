import { useEffect, useState } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { api } from '../services/api';
import type { AppConfig, DownloadJob, HistoryItem } from '../types/media';

export function useDownloadSocket() {
  const [connected, setConnected] = useState(false);
  const [appVersion, setAppVersion] = useState('5.8.0');
  const [isPortable, setIsPortable] = useState(false);
  const [githubIssuesUrl, setGithubIssuesUrl] = useState<string | null>(null);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [config, setConfig] = useState<AppConfig>({ downloadDir: '', maxConcurrent: 2 });

  useEffect(() => {
    let unmounted = false;
    const unlisteners: UnlistenFn[] = [];

    const upsertJob = (incoming: DownloadJob) => {
      setJobs((prev) => {
        const idx = prev.findIndex((j) => j.id === incoming.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = incoming;
          return next;
        }
        return [incoming, ...prev].slice(0, 20);
      });
    };

    api
      .getInitialState()
      .then((init) => {
        if (unmounted) return;
        if (init.appVersion) setAppVersion(init.appVersion);
        if (typeof init.isPortable === 'boolean') setIsPortable(init.isPortable);
        if (init.githubIssuesUrl !== undefined) setGithubIssuesUrl(init.githubIssuesUrl ?? null);
        if (Array.isArray(init.history)) setHistory(init.history);
        if (init.config) setConfig(init.config);
        setConnected(true);
      })
      .catch(() => setConnected(false));

    Promise.all([
      listen<{ job: DownloadJob }>('job_created', (e) => upsertJob(e.payload.job)),
      listen<{ job: DownloadJob }>('job_progress', (e) => upsertJob(e.payload.job)),
      listen<{ history: HistoryItem[] }>('history_updated', (e) => setHistory(e.payload.history)),
      listen<{ maxConcurrent: number }>('config_updated', (e) =>
        setConfig((prev) => ({ ...prev, maxConcurrent: e.payload.maxConcurrent }))
      )
    ]).then((fns) => {
      if (unmounted) {
        fns.forEach((fn) => fn());
      } else {
        unlisteners.push(...fns);
      }
    });

    return () => {
      unmounted = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const dismissJob = (id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  };

  const clearFinishedJobs = () => {
    setJobs((prev) =>
      prev.filter((j) => !['completed', 'cancelled', 'error'].includes(j.status))
    );
  };

  return {
    connected,
    appVersion,
    isPortable,
    githubIssuesUrl,
    jobs,
    history,
    setHistory,
    config,
    setConfig,
    dismissJob,
    clearFinishedJobs
  };
}
