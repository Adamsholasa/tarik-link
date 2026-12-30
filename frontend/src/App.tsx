import { useCallback, useEffect, useRef, useState } from 'react';

import { Header, type BackendConnectionState } from './components/Header';
import { HistoryList } from './components/HistoryList';
import { AlertIcon } from './components/Icons';
import { JobProgress } from './components/JobProgress';
import { PreviewCard } from './components/PreviewCard';
import { SettingsModal } from './components/SettingsModal';
import { modeToQuickTab, UrlInputCard, type QuickTabId } from './components/UrlInputCard';
import { useDownloadJob, type CompletedDownloadRecord } from './hooks/useDownloadJob';
import { useShareTarget } from './hooks/useShareTarget';
import { ApiError, checkHealth, inspectUrl } from './services/apiClient';
import {
  addHistoryItem,
  clearHistory,
  getHistory,
  getSettings,
  removeHistoryItem,
  saveSettings,
} from './services/historyStore';
import type {
  AppSettings,
  AudioFormat,
  HistoryItem,
  InspectResponse,
  MediaMode,
} from './types/api';
import { looksLikeDirectFileUrl } from './utils/formatters';

function resolveModeForRequest(tab: QuickTabId, rawUrl: string): MediaMode {
  if (tab === 'media') {
    return looksLikeDirectFileUrl(rawUrl) ? 'direct' : 'gallery';
  }
  return tab;
}

function pickInitialFormatId(
  preview: InspectResponse,
  preferredQuality: AppSettings['defaultQuality'],
): string {
  if (preview.formats.length === 0) {
    return 'best';
  }
  const exact = preview.formats.find((item) => item.format_id === preferredQuality);
  if (exact) {
    return exact.format_id;
  }
  return preview.formats[0].format_id;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const [history, setHistory] = useState<HistoryItem[]>(() => getHistory());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [connection, setConnection] = useState<BackendConnectionState>(() =>
    getSettings().backendUrl ? { status: 'checking' } : { status: 'unconfigured' },
  );

  const [url, setUrl] = useState('');
  const [activeTab, setActiveTab] = useState<QuickTabId>(() =>
    modeToQuickTab(getSettings().defaultMode),
  );
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [errorNeedsSettings, setErrorNeedsSettings] = useState(false);

  const [preview, setPreview] = useState<InspectResponse | null>(null);
  const [inspectedUrl, setInspectedUrl] = useState('');
  const [inspectedMode, setInspectedMode] = useState<MediaMode>('auto');
  const [selectedFormatId, setSelectedFormatId] = useState('best');
  const [noWatermark, setNoWatermark] = useState(true);
  const pendingShareInspectRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#141413' : '#F5F2EB');
    }
  }, [settings.theme]);

  const refreshHealth = useCallback(async (targetSettings?: AppSettings) => {
    const current = targetSettings ?? getSettings();
    if (!current.backendUrl) {
      setConnection({ status: 'unconfigured' });
      return;
    }
    setConnection({ status: 'checking' });
    try {
      const health = await checkHealth({
        backendUrl: current.backendUrl,
        apiKey: current.apiKey,
      });
      setConnection({ status: 'online', health });
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Backend sedang Offline atau URL tunnel Colab sudah berubah.';
      setConnection({ status: 'offline', message });
    }
  }, []);

  useEffect(() => {
    void refreshHealth(settings);
  }, [refreshHealth, settings]);

  const handleDownloadCompleted = useCallback((record: CompletedDownloadRecord) => {
    setHistory(addHistoryItem(record));
  }, []);

  const { job, isBusy: isDownloading, startJob, resetJob } = useDownloadJob(
    handleDownloadCompleted,
  );

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const updated = saveSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const handleSaveSettings = (partial: Partial<AppSettings>) => {
    const updated = saveSettings(partial);
    setSettings(updated);
    if (partial.defaultMode) {
      setActiveTab(modeToQuickTab(partial.defaultMode));
    }
    setInspectError(null);
    setErrorNeedsSettings(false);
  };

  const handleInspect = useCallback(
    async (overrideUrl?: string) => {
      pendingShareInspectRef.current = null;
      const trimmed = (overrideUrl ?? url).trim();
      if (!trimmed) {
        setInspectError('Masukkan tautan http atau https terlebih dahulu.');
        setErrorNeedsSettings(false);
        return;
      }

      if (!/^https?:\/\//i.test(trimmed)) {
        setInspectError('Tautan harus diawali dengan http:// atau https://.');
        setErrorNeedsSettings(false);
        return;
      }

      const requestMode = resolveModeForRequest(activeTab, trimmed);
      setIsInspecting(true);
      setInspectError(null);
      setErrorNeedsSettings(false);
      setPreview(null);

      try {
        const result = await inspectUrl({ url: trimmed, mode: requestMode });
        setPreview(result);
        setInspectedUrl(trimmed);
        setInspectedMode(requestMode);
        setSelectedFormatId(pickInitialFormatId(result, settings.defaultQuality));
        setNoWatermark(true);
      } catch (err) {
        if (err instanceof ApiError) {
          setInspectError(err.message);
          const needsConfig =
            err.code === 'UNCONFIGURED' ||
            err.code === 'NETWORK' ||
            err.code === 'UNAUTHORIZED';
          setErrorNeedsSettings(needsConfig);
          if (err.code === 'NETWORK') {
            setConnection({ status: 'offline', message: err.message });
          }
        } else {
          setInspectError('Gagal memeriksa tautan. Coba ulang beberapa saat lagi.');
        }
      } finally {
        setIsInspecting(false);
      }
    },
    [activeTab, settings.defaultQuality, url],
  );

  const handleSharedUrl = useCallback((sharedUrl: string) => {
    setUrl(sharedUrl);
    setInspectError(null);
    setErrorNeedsSettings(false);
    pendingShareInspectRef.current = sharedUrl;
  }, []);

  useShareTarget(handleSharedUrl);

  useEffect(() => {
    const pendingUrl = pendingShareInspectRef.current;
    if (!pendingUrl) {
      return;
    }
    if (connection.status === 'online') {
      pendingShareInspectRef.current = null;
      void handleInspect(pendingUrl);
    } else if (connection.status === 'offline' || connection.status === 'unconfigured') {
      pendingShareInspectRef.current = null;
    }
  }, [connection.status, handleInspect]);

  const handleStartDownload = () => {
    if (!preview || !inspectedUrl) {
      return;
    }
    const chosen =
      preview.formats.find((opt) => opt.format_id === selectedFormatId) ?? preview.formats[0];

    let audioFormat: AudioFormat | null = null;
    let downloadMode: MediaMode = inspectedMode;
    let formatId: string | null = chosen?.format_id ?? null;

    if (formatId === 'audio_mp3') {
      audioFormat = 'mp3';
      downloadMode = 'audio';
    } else if (formatId === 'audio_m4a') {
      audioFormat = 'm4a';
      downloadMode = 'audio';
    } else if (chosen?.type === 'audio') {
      downloadMode = 'audio';
      audioFormat = chosen.ext === 'm4a' ? 'm4a' : 'mp3';
    }

    // For TikTok with No Watermark enabled, ensure default clean yt-dlp stream behavior.
    const isTikTok = preview.platform.toLowerCase().includes('tiktok');
    if (isTikTok && noWatermark && downloadMode !== 'audio' && formatId === 'best') {
      formatId = 'best';
    }

    void startJob({
      url: inspectedUrl,
      mode: downloadMode,
      formatId,
      audioFormat,
      title: preview.title,
      platform: preview.platform,
      formatLabel: chosen?.label ?? 'Best Quality',
    });
  };

  const handleReuseUrl = (savedUrl: string) => {
    setUrl(savedUrl);
    setInspectError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRemoveHistoryItem = (id: string) => {
    setHistory(removeHistoryItem(id));
  };

  const handleClearHistory = () => {
    setHistory(clearHistory());
  };

  const showOfflineBanner =
    connection.status === 'unconfigured' || connection.status === 'offline';

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-ground)] text-[var(--text-primary)]">
      <Header
        connection={connection}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
        onRefreshHealth={() => void refreshHealth(settings)}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-12 pt-5 sm:px-6 sm:pt-7">
        {showOfflineBanner && (
          <div
            role="status"
            className="mb-5 flex flex-col gap-3 rounded-xl border border-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] p-4 text-[var(--status-warn-fg)] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="min-w-0 text-sm">
                <p className="font-bold">
                  {connection.status === 'unconfigured'
                    ? 'Backend Base URL belum diatur'
                    : 'Backend sedang Offline'}
                </p>
                <p className="mt-0.5 text-xs sm:text-sm">
                  {connection.status === 'unconfigured'
                    ? 'Nyalakan notebook Colab atau server lokal, lalu tempel URL backend di Pengaturan.'
                    : connection.message}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {connection.status === 'offline' && (
                <button
                  type="button"
                  onClick={() => void refreshHealth(settings)}
                  className="min-h-[44px] rounded-lg border border-current px-3.5 text-xs font-bold hover:opacity-85"
                >
                  Cek Ulang
                </button>
              )}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="min-h-[44px] rounded-lg bg-[var(--status-warn-fg)] px-4 text-xs font-bold text-[var(--status-warn-bg)] hover:opacity-90"
              >
                Atur URL Backend
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-start lg:gap-6">
          <div className="min-w-0 space-y-5">
            <UrlInputCard
              url={url}
              activeTab={activeTab}
              isInspecting={isInspecting}
              inspectError={inspectError}
              errorNeedsSettings={errorNeedsSettings}
              onUrlChange={(value) => {
                pendingShareInspectRef.current = null;
                setUrl(value);
                if (inspectError) setInspectError(null);
              }}
              onTabChange={setActiveTab}
              onSubmitInspect={() => void handleInspect()}
              onOpenSettings={() => setSettingsOpen(true)}
            />

            <JobProgress
              job={job}
              onReset={resetJob}
              onRetry={preview ? handleStartDownload : undefined}
            />

            {preview && (
              <PreviewCard
                preview={preview}
                selectedFormatId={selectedFormatId}
                noWatermark={noWatermark}
                isDownloading={isDownloading}
                onSelectFormat={setSelectedFormatId}
                onToggleNoWatermark={setNoWatermark}
                onStartDownload={handleStartDownload}
              />
            )}
          </div>

          <aside className="min-w-0" aria-label="Riwayat unduhan tersimpan">
            <HistoryList
              items={history}
              onReuseUrl={handleReuseUrl}
              onRemoveItem={handleRemoveHistoryItem}
            />
          </aside>
        </div>
      </main>

      <footer className="border-t border-[var(--border-soft)] px-4 py-4 text-center text-xs text-[var(--text-secondary)]">
        Universal Link Downloader · Hanya untuk tautan media dan file publik tanpa DRM.
      </footer>

      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        historyCount={history.length}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
