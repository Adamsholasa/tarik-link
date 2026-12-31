import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowUp, Loader2 } from 'lucide-react';

import { AppSidebar, type ShellRoute } from './components/AppSidebar';
import { CommandPalette } from './components/CommandPalette';
import { FloatingStatusPill } from './components/FloatingStatusPill';
import { Header, type BackendConnectionState } from './components/Header';
import { HistoryList } from './components/HistoryList';
import { AlertIcon } from './components/Icons';
import { JobProgress } from './components/JobProgress';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PreviewCard } from './components/PreviewCard';
import { PreviewSkeleton } from './components/PreviewSkeleton';
import { SettingsModal } from './components/SettingsModal';
import { modeToQuickTab, UrlInputCard, type QuickTabId } from './components/UrlInputCard';
import { useDownloadJob, type CompletedDownloadRecord } from './hooks/useDownloadJob';
import { usePwaInstall } from './hooks/usePwaInstall';
import { extractHashUrl, useShareTarget } from './hooks/useShareTarget';
import { ToolsCatalog } from './tools/components/ToolsCatalog';
import { ToolViewWrapper } from './tools/components/ToolViewWrapper';
import { findToolById, TOOL_CATEGORIES, type ToolCategory } from './tools/registry';
import {
  getToolPreferences,
  recordRecentTool,
  togglePinnedTool,
  type ToolPreferences,
} from './tools/utils/toolPrefsStore';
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

interface DeletedHistoryUndo {
  item: HistoryItem;
  index: number;
}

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

function persistHistorySnapshot(items: HistoryItem[]): void {
  try {
    window.localStorage.setItem('uld_history_v1', JSON.stringify(items));
  } catch {
    // Ignore storage errors safely.
  }
}

const VALID_CATEGORIES = new Set<string>(TOOL_CATEGORIES.map((c) => c.id));

function parseAppRouteFromHash(hash: string): ShellRoute {
  if (!hash || hash === '#' || hash === '#/' || hash === '#downloader') {
    return { kind: 'downloader' };
  }
  if (extractHashUrl(hash)) {
    return { kind: 'downloader' };
  }

  const trimmed = hash.replace(/^#\/?/, '');
  if (trimmed === 'tools') {
    return { kind: 'tools', category: 'all' };
  }
  if (trimmed.startsWith('tools/')) {
    const rawCat = trimmed.slice('tools/'.length);
    if (VALID_CATEGORIES.has(rawCat)) {
      return { kind: 'tools', category: rawCat as ToolCategory };
    }
    return { kind: 'tools', category: 'all' };
  }
  if (trimmed.startsWith('tool/')) {
    const toolId = trimmed.slice('tool/'.length);
    if (findToolById(toolId)) {
      return { kind: 'tool', toolId };
    }
    return { kind: 'tools', category: 'all' };
  }
  return { kind: 'downloader' };
}

function routeToHash(route: ShellRoute): string {
  if (route.kind === 'downloader') {
    return '';
  }
  if (route.kind === 'tools') {
    return route.category === 'all' ? '#tools' : `#tools/${route.category}`;
  }
  return `#tool/${route.toolId}`;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const [history, setHistory] = useState<HistoryItem[]>(() => getHistory());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showFab, setShowFab] = useState(false);
  const [pullY, setPullY] = useState(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const [route, setRoute] = useState<ShellRoute>(() =>
    typeof window !== 'undefined' ? parseAppRouteFromHash(window.location.hash) : { kind: 'downloader' },
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toolSearch, setToolSearch] = useState('');
  const [toolPrefs, setToolPrefs] = useState<ToolPreferences>(() => getToolPreferences());
  const { canInstall, promptInstall } = usePwaInstall();
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);
  const catalogSearchRef = useRef<HTMLInputElement | null>(null);
  const pullStartYRef = useRef<number | null>(null);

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
  const [shakeKey, setShakeKey] = useState(0);

  const [preview, setPreview] = useState<InspectResponse | null>(null);
  const [inspectedUrl, setInspectedUrl] = useState('');
  const [inspectedMode, setInspectedMode] = useState<MediaMode>('auto');
  const [selectedFormatId, setSelectedFormatId] = useState('best');
  const [noWatermark, setNoWatermark] = useState(true);

  const [undoRecord, setUndoRecord] = useState<DeletedHistoryUndo | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const pendingShareInspectRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    root.setAttribute('data-accent', settings.accentTheme || 'sholix');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0D0E17' : '#F5F3EE');
    }
  }, [settings.accentTheme, settings.theme]);

  const applyThemeDirect = useCallback(() => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const updated = saveSettings({ theme: nextTheme });
    setSettings(updated);
  }, [settings.theme]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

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

  const {
    job,
    isBusy: isDownloading,
    startJob,
    retryWithProxy,
    resetJob,
  } = useDownloadJob(handleDownloadCompleted);

  const handleToggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const applyNextTheme = () => {
      const updated = saveSettings({ theme: nextTheme });
      setSettings(updated);
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const docWithTransition = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (prefersReduced || typeof docWithTransition.startViewTransition !== 'function') {
      applyNextTheme();
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const y = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = docWithTransition.startViewTransition(() => {
      flushSync(() => {
        applyNextTheme();
      });
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 380,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    });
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
    async (overrideUrl?: string, options?: { autoDownloadAfter?: boolean }) => {
      const autoDownloadAfter = options?.autoDownloadAfter ?? false;
      pendingShareInspectRef.current = null;
      const trimmed = (overrideUrl ?? url).trim();
      if (!trimmed) {
        setInspectError('Masukkan tautan http atau https terlebih dahulu.');
        setErrorNeedsSettings(false);
        setShakeKey((prev) => prev + 1);
        return;
      }

      if (!/^https?:\/\//i.test(trimmed)) {
        setInspectError('Tautan harus diawali dengan http:// atau https://.');
        setErrorNeedsSettings(false);
        setShakeKey((prev) => prev + 1);
        return;
      }

      const requestMode = resolveModeForRequest(activeTab, trimmed);
      resetJob();
      setIsInspecting(true);
      setInspectError(null);
      setErrorNeedsSettings(false);
      setPreview(null);

      try {
        const result = await inspectUrl({ url: trimmed, mode: requestMode });
        const initialFormatId = pickInitialFormatId(result, settings.defaultQuality);
        setPreview(result);
        setInspectedUrl(trimmed);
        setInspectedMode(requestMode);
        setSelectedFormatId(initialFormatId);
        setNoWatermark(true);

        const pickerCount = result.picker_items?.length ?? 0;
        if (autoDownloadAfter && pickerCount <= 1) {
          const chosen =
            result.formats.find((opt) => opt.format_id === initialFormatId) ?? result.formats[0];
          const isAudioChoice = requestMode === 'audio' || chosen?.type === 'audio';
          const resolvedAudioFormat: AudioFormat = isAudioChoice
            ? chosen?.format_id?.startsWith('audio_')
              ? (chosen.format_id.replace('audio_', '') as AudioFormat)
              : settings.audioFormat
            : 'best';

          void startJob({
            url: trimmed,
            mode: isAudioChoice ? 'audio' : requestMode,
            formatId: chosen?.format_id ?? null,
            audioFormat: resolvedAudioFormat,
            audioBitrate: settings.audioBitrate,
            filenameStyle: settings.filenameStyle,
            forceProxy: settings.forceProxy,
            title: result.title,
            platform: result.platform,
            formatLabel: chosen?.label ?? 'Best Quality',
          });
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setInspectError(err.message);
          const needsConfig =
            err.code === 'UNCONFIGURED' ||
            err.code === 'NETWORK' ||
            err.code === 'UNAUTHORIZED';
          setErrorNeedsSettings(needsConfig);
          if (err.code === 'VALIDATION') {
            setShakeKey((prev) => prev + 1);
          }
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
    [
      activeTab,
      resetJob,
      settings.audioBitrate,
      settings.audioFormat,
      settings.defaultQuality,
      settings.filenameStyle,
      settings.forceProxy,
      startJob,
      url,
    ],
  );

  const handleSharedUrl = useCallback((sharedUrl: string) => {
    setRoute({ kind: 'downloader' });
    setUrl(sharedUrl);
    setInspectError(null);
    setErrorNeedsSettings(false);
    pendingShareInspectRef.current = sharedUrl;
  }, []);

  useShareTarget(handleSharedUrl);

  const navigateTo = useCallback((nextRoute: ShellRoute) => {
    setRoute(nextRoute);
    if (nextRoute.kind === 'tool') {
      setToolPrefs(recordRecentTool(nextRoute.toolId));
    }
    const targetHash = routeToHash(nextRoute);
    if (typeof window !== 'undefined') {
      if (!targetHash) {
        if (window.location.hash) {
          window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
        }
      } else if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${targetHash}`);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleTogglePinTool = useCallback((toolId: string) => {
    setToolPrefs(togglePinnedTool(toolId));
  }, []);

  useEffect(() => {
    const syncFromLocation = () => {
      const next = parseAppRouteFromHash(window.location.hash);
      setRoute(next);
      if (next.kind === 'tool') {
        setToolPrefs(recordRecentTool(next.toolId));
      }
    };
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('popstate', syncFromLocation);
    return () => {
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 24);
      setShowFab(y > 320);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleTouchStartPull = (event: React.TouchEvent<HTMLElement>) => {
    if (route.kind !== 'downloader' || window.scrollY > 2 || settingsOpen || commandOpen) {
      pullStartYRef.current = null;
      return;
    }
    pullStartYRef.current = event.touches[0]?.clientY ?? null;
  };

  const handleTouchMovePull = (event: React.TouchEvent<HTMLElement>) => {
    if (pullStartYRef.current === null || window.scrollY > 2) {
      return;
    }
    const delta = (event.touches[0]?.clientY ?? 0) - pullStartYRef.current;
    if (delta > 0) {
      const damped = Math.min(84, Math.round(delta * 0.45));
      setPullY(damped);
    } else {
      setPullY(0);
    }
  };

  const handleTouchEndPull = () => {
    if (pullY >= 60 && route.kind === 'downloader' && !isPullRefreshing) {
      setIsPullRefreshing(true);
      void refreshHealth(settings).finally(() => {
        setIsPullRefreshing(false);
        setPullY(0);
      });
    } else {
      setPullY(0);
    }
    pullStartYRef.current = null;
  };

  useEffect(() => {
    if (route.kind === 'tool') {
      const found = findToolById(route.toolId);
      document.title = found ? `${found.name} | SHOLIX` : 'Katalog Tools | SHOLIX';
    } else if (route.kind === 'tools') {
      document.title = 'Katalog Tools | SHOLIX';
    } else {
      document.title = 'SHOLIX - All your tools. One place.';
    }
  }, [route]);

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

    let audioFormat: AudioFormat = 'best';
    let downloadMode: MediaMode = inspectedMode;
    let formatId: string | null = chosen?.format_id ?? null;

    if (formatId === 'audio_best') {
      audioFormat = 'best';
      downloadMode = 'audio';
    } else if (formatId === 'audio_mp3') {
      audioFormat = 'mp3';
      downloadMode = 'audio';
    } else if (formatId === 'audio_m4a') {
      audioFormat = 'm4a';
      downloadMode = 'audio';
    } else if (formatId === 'audio_opus') {
      audioFormat = 'opus';
      downloadMode = 'audio';
    } else if (formatId === 'audio_wav') {
      audioFormat = 'wav';
      downloadMode = 'audio';
    } else if (chosen?.type === 'audio' || downloadMode === 'audio') {
      downloadMode = 'audio';
      audioFormat = settings.audioFormat;
    }

    const isTikTok = preview.platform.toLowerCase().includes('tiktok');
    if (isTikTok && noWatermark && downloadMode !== 'audio' && formatId === 'best') {
      formatId = 'best';
    }

    void startJob({
      url: inspectedUrl,
      mode: downloadMode,
      formatId,
      audioFormat,
      audioBitrate: settings.audioBitrate,
      filenameStyle: settings.filenameStyle,
      forceProxy: settings.forceProxy,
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
    const targetIndex = history.findIndex((item) => item.id === id);
    const targetItem = targetIndex >= 0 ? history[targetIndex] : null;
    const nextHistory = removeHistoryItem(id);
    setHistory(nextHistory);

    if (targetItem) {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoRecord({ item: targetItem, index: targetIndex });
      undoTimerRef.current = window.setTimeout(() => {
        setUndoRecord(null);
      }, 5000);
    }
  };

  const handleUndoRemove = () => {
    if (!undoRecord) {
      return;
    }
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setHistory((current) => {
      if (current.some((item) => item.id === undoRecord.item.id)) {
        return current;
      }
      const next = [...current];
      const insertAt = Math.min(undoRecord.index, next.length);
      next.splice(insertAt, 0, undoRecord.item);
      persistHistorySnapshot(next);
      return next;
    });
    setUndoRecord(null);
  };

  const handleClearHistory = () => {
    setUndoRecord(null);
    setHistory(clearHistory());
  };

  const activeTool = route.kind === 'tool' ? findToolById(route.toolId) : undefined;
  const showOfflineBanner =
    route.kind === 'downloader' &&
    (connection.status === 'unconfigured' || connection.status === 'offline');

  const headerHeading =
    route.kind === 'downloader' ? 'Downloader' : 'Tools Client-Side';

  const headerSubheading =
    route.kind === 'downloader'
      ? 'All your tools. One place. · Analisis tautan media publik'
      : 'All your tools. One place. · Langsung di browser Anda';

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh bg-[var(--bg-ground)] text-[var(--text-primary)]">
        <AppSidebar
          route={route}
          activeToolCategory={activeTool?.category ?? null}
          pinnedToolIds={toolPrefs.pinnedToolIds}
          collapsed={sidebarCollapsed}
          searchQuery={toolSearch}
          searchInputRef={sidebarSearchRef}
          canInstallPwa={canInstall}
          onInstallPwa={() => void promptInstall()}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onNavigateDownloader={() => navigateTo({ kind: 'downloader' })}
          onNavigateTools={(cat) => navigateTo({ kind: 'tools', category: cat })}
          onOpenTool={(toolId) => navigateTo({ kind: 'tool', toolId })}
          onSearchChange={setToolSearch}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            connection={connection}
            theme={settings.theme}
            heading={headerHeading}
            subheading={headerSubheading}
            scrolled={isScrolled}
            canInstallPwa={canInstall}
            onInstallPwa={() => void promptInstall()}
            onToggleTheme={handleToggleTheme}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenCommandPalette={() => setCommandOpen(true)}
            onRefreshHealth={() => void refreshHealth(settings)}
          />

          <FloatingStatusPill job={job} />

          <motion.main
            onTouchStart={handleTouchStartPull}
            onTouchMove={handleTouchMovePull}
            onTouchEnd={handleTouchEndPull}
            animate={{
              scale: settingsOpen || commandOpen ? 0.988 : 1,
              opacity: settingsOpen || commandOpen ? 0.9 : 1,
            }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-5xl flex-1 origin-top px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:pb-12"
          >
            {(pullY > 10 || isPullRefreshing) && route.kind === 'downloader' && (
              <div
                aria-live="polite"
                style={{ height: isPullRefreshing ? 44 : Math.max(24, Math.round(pullY * 0.65)) }}
                className="mb-3 flex items-center justify-center gap-2 overflow-hidden text-xs font-semibold text-[var(--text-secondary)]"
              >
                <Loader2
                  className={`h-4 w-4 text-[var(--accent)] ${isPullRefreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {isPullRefreshing
                    ? 'Memeriksa status backend...'
                    : pullY >= 60
                      ? 'Lepas untuk cek status backend'
                      : 'Tarik ke bawah untuk segarkan'}
                </span>
              </div>
            )}
            {showOfflineBanner && (
              <div
                role="status"
                className="mb-5 flex flex-col gap-3 rounded-2xl border border-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] p-4 text-[var(--status-warn-fg)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
                  <div className="min-w-0 text-sm">
                    <p className="font-bold">
                      {connection.status === 'unconfigured'
                        ? 'Server unduhan belum terhubung'
                        : 'Server sedang Offline'}
                    </p>
                    <p className="mt-0.5 text-xs sm:text-sm">
                      {connection.status === 'unconfigured'
                        ? 'Hubungkan ke backend Hugging Face Spaces atau server Anda lewat menu Pengaturan.'
                        : connection.message}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {connection.status === 'offline' && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => void refreshHealth(settings)}
                      className="min-h-[44px] rounded-xl border border-current px-3.5 text-xs font-bold hover:opacity-85"
                    >
                      Cek Ulang
                    </motion.button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="min-h-[44px] rounded-xl bg-[var(--status-warn-fg)] px-4 text-xs font-bold text-[var(--status-warn-bg)] hover:opacity-90"
                  >
                    Atur URL Backend
                  </motion.button>
                </div>
              </div>
            )}

            {route.kind === 'downloader' ? (
              <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 lg:items-start">
                <div className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-7">
                  <UrlInputCard
                    url={url}
                    activeTab={activeTab}
                    isInspecting={isInspecting}
                    isQuickBusy={isDownloading}
                    inspectError={inspectError}
                    errorNeedsSettings={errorNeedsSettings}
                    shakeKey={shakeKey}
                    onUrlChange={(value) => {
                      pendingShareInspectRef.current = null;
                      setUrl(value);
                      if (inspectError) setInspectError(null);
                    }}
                    onTabChange={setActiveTab}
                    onSubmitInspect={() => void handleInspect()}
                    onQuickDownload={(targetUrl) => void handleInspect(targetUrl, { autoDownloadAfter: true })}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />

                  <JobProgress
                    job={job}
                    onReset={resetJob}
                    onRetry={preview ? handleStartDownload : undefined}
                    onRetryWithProxy={retryWithProxy}
                  />

                  <AnimatePresence mode="wait">
                    {isInspecting ? (
                      <motion.div
                        key="preview-skeleton"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        <PreviewSkeleton />
                      </motion.div>
                    ) : preview ? (
                      <motion.div
                        key={`preview-${inspectedUrl}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <PreviewCard
                          preview={preview}
                          selectedFormatId={selectedFormatId}
                          noWatermark={noWatermark}
                          isDownloading={isDownloading}
                          jobPhase={job.phase}
                          jobProgress={job.progress}
                          onSelectFormat={setSelectedFormatId}
                          onToggleNoWatermark={setNoWatermark}
                          onStartDownload={handleStartDownload}
                        />
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>

                <aside className="min-w-0 lg:col-span-5" aria-label="Riwayat unduhan tersimpan">
                  <HistoryList
                    items={history}
                    onReuseUrl={handleReuseUrl}
                    onRemoveItem={handleRemoveHistoryItem}
                  />
                </aside>
              </div>
            ) : route.kind === 'tools' ? (
              <ToolsCatalog
                selectedCategory={route.category}
                searchQuery={toolSearch}
                pinnedToolIds={toolPrefs.pinnedToolIds}
                recentToolIds={toolPrefs.recentToolIds}
                catalogSearchRef={catalogSearchRef}
                onSelectCategory={(cat) => navigateTo({ kind: 'tools', category: cat })}
                onSearchChange={setToolSearch}
                onOpenTool={(toolId) => navigateTo({ kind: 'tool', toolId })}
                onTogglePin={handleTogglePinTool}
              />
            ) : activeTool ? (
              <ToolViewWrapper
                tool={activeTool}
                onBackToCatalog={() => navigateTo({ kind: 'tools', category: activeTool.category })}
                onGoDownloader={() => navigateTo({ kind: 'downloader' })}
              />
            ) : (
              <ToolsCatalog
                selectedCategory="all"
                searchQuery={toolSearch}
                pinnedToolIds={toolPrefs.pinnedToolIds}
                recentToolIds={toolPrefs.recentToolIds}
                catalogSearchRef={catalogSearchRef}
                onSelectCategory={(cat) => navigateTo({ kind: 'tools', category: cat })}
                onSearchChange={setToolSearch}
                onOpenTool={(toolId) => navigateTo({ kind: 'tool', toolId })}
                onTogglePin={handleTogglePinTool}
              />
            )}
          </motion.main>

          <footer className="mb-[calc(88px+env(safe-area-inset-bottom))] border-t border-[var(--border-soft)] px-4 py-4 text-center text-xs text-[var(--text-secondary)] lg:mb-0">
            SHOLIX · All your tools. One place. · Media publik & utilitas client-side.
          </footer>
        </div>

        <MobileBottomNav
          route={route}
          settingsOpen={settingsOpen}
          onNavigateDownloader={() => navigateTo({ kind: 'downloader' })}
          onNavigateTools={() => navigateTo({ kind: 'tools', category: 'all' })}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <AnimatePresence>
          {showFab && !settingsOpen && !commandOpen && (
            <motion.button
              key="scroll-top-fab"
              type="button"
              initial={{ opacity: 0, scale: 0.86, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.86, y: 10 }}
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Kembali ke atas"
              title="Kembali ke atas"
              className="liquid-glass fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-[46px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[var(--text-primary)] lg:bottom-6 lg:right-6"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ke Atas</span>
            </motion.button>
          )}
        </AnimatePresence>

        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 lg:bottom-4">
          <AnimatePresence>
            {undoRecord && (
              <motion.div
                key={`undo-${undoRecord.item.id}`}
                initial={{ opacity: 0, y: 20, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                role="status"
                className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] shadow-lg"
              >
                <span className="min-w-0 truncate">
                  Riwayat dihapus: <strong>{undoRecord.item.title}</strong>
                </span>
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  type="button"
                  onClick={handleUndoRemove}
                  className="min-h-[44px] shrink-0 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Undo
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <SettingsModal
          isOpen={settingsOpen}
          settings={settings}
          historyCount={history.length}
          canInstallPwa={canInstall}
          onInstallPwa={() => void promptInstall()}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
          onClearHistory={handleClearHistory}
        />

        <CommandPalette
          isOpen={commandOpen}
          theme={settings.theme}
          onClose={() => setCommandOpen(false)}
          onNavigateDownloader={(prefillUrl) => {
            navigateTo({ kind: 'downloader' });
            if (prefillUrl) {
              setUrl(prefillUrl);
              setInspectError(null);
              setErrorNeedsSettings(false);
              void handleInspect(prefillUrl);
            }
          }}
          onNavigateTools={() => navigateTo({ kind: 'tools', category: 'all' })}
          onOpenTool={(toolId) => navigateTo({ kind: 'tool', toolId })}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleTheme={applyThemeDirect}
        />
      </div>
    </MotionConfig>
  );
}
