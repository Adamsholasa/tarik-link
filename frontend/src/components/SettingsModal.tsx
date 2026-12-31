import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { Smartphone } from 'lucide-react';

import { ApiError, checkHealth } from '../services/apiClient';
import type {
  AccentThemeId,
  AppSettings,
  AudioBitrate,
  AudioFormat,
  DefaultQuality,
  FilenameStyle,
  MediaMode,
} from '../types/api';
import { AlertIcon, CheckIcon, CloseIcon, RefreshIcon, TrashIcon } from './Icons';
import { SquashToggle } from './MotionPrimitives';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  historyCount: number;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  onClose: () => void;
  onSave: (next: Partial<AppSettings>) => void;
  onClearHistory: () => void;
}

type TestState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok'; message: string }
  | { kind: 'error'; message: string };

const HOLD_DURATION_MS = 1200;

const QUALITY_OPTIONS: ReadonlyArray<{ value: DefaultQuality; label: string }> = [
  { value: 'best', label: 'Best Quality (Auto)' },
  { value: '1080p', label: 'Video 1080p (MP4)' },
  { value: '720p', label: 'Video 720p (MP4)' },
  { value: '480p', label: 'Video 480p (MP4)' },
  { value: '360p', label: 'Video 360p (MP4)' },
  { value: 'audio_best', label: 'Audio Only (Best / Asli)' },
  { value: 'audio_mp3', label: 'Audio Only (MP3)' },
  { value: 'audio_m4a', label: 'Audio Only (M4A)' },
  { value: 'audio_opus', label: 'Audio Only (OPUS)' },
  { value: 'audio_wav', label: 'Audio Only (WAV)' },
];

const MODE_OPTIONS: ReadonlyArray<{ value: MediaMode; label: string }> = [
  { value: 'auto', label: 'Otomatis (deteksi engine)' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio Only' },
  { value: 'mute', label: 'Mute (Video Tanpa Audio)' },
  { value: 'gallery', label: 'Gambar / Galeri' },
  { value: 'direct', label: 'File Langsung (Direct)' },
];

const AUDIO_FORMAT_OPTIONS: ReadonlyArray<{ value: AudioFormat; label: string }> = [
  { value: 'best', label: 'Best (tanpa re-encode)' },
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A' },
  { value: 'opus', label: 'OPUS' },
  { value: 'wav', label: 'WAV (lossless)' },
];

const AUDIO_BITRATE_OPTIONS: ReadonlyArray<{ value: AudioBitrate; label: string }> = [
  { value: '128', label: '128 kbps (standar)' },
  { value: '192', label: '192 kbps (jernih)' },
  { value: '320', label: '320 kbps (maksimal)' },
];

const FILENAME_STYLE_OPTIONS: ReadonlyArray<{ value: FilenameStyle; label: string }> = [
  { value: 'pretty', label: 'Pretty (Judul (720p).mp4)' },
  { value: 'classic', label: 'Classic (platform_id_720p.mp4)' },
  { value: 'basic', label: 'Basic (Judul (720p, platform).mp4)' },
  { value: 'nerdy', label: 'Nerdy (Judul (720p, platform, id).mp4)' },
];

const ACCENT_PRESETS: ReadonlyArray<{
  id: AccentThemeId;
  label: string;
  lightHex: string;
  darkHex: string;
  secondaryHex?: string;
}> = [
  { id: 'sholix', label: 'SHOLIX Purple', lightHex: '#623CEA', darkHex: '#9B7FFF', secondaryHex: '#C7F36B' },
  { id: 'terracotta', label: 'Warm Terracotta', lightHex: '#C2410C', darkHex: '#FB923C' },
  { id: 'emerald', label: 'Emerald', lightHex: '#047857', darkHex: '#34D399' },
  { id: 'ocean', label: 'Ocean Blue', lightHex: '#1D4ED8', darkHex: '#60A5FA' },
  { id: 'coral', label: 'Coral', lightHex: '#DC2626', darkHex: '#FF806B' },
];

export function SettingsModal({
  isOpen,
  settings,
  historyCount,
  canInstallPwa = false,
  onInstallPwa,
  onClose,
  onSave,
  onClearHistory,
}: SettingsModalProps) {
  const [backendUrl, setBackendUrl] = useState(settings.backendUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [defaultQuality, setDefaultQuality] = useState<DefaultQuality>(settings.defaultQuality);
  const [defaultMode, setDefaultMode] = useState<MediaMode>(settings.defaultMode);
  const [audioFormat, setAudioFormat] = useState<AudioFormat>(settings.audioFormat);
  const [audioBitrate, setAudioBitrate] = useState<AudioBitrate>(settings.audioBitrate);
  const [filenameStyle, setFilenameStyle] = useState<FilenameStyle>(settings.filenameStyle);
  const [forceProxy, setForceProxy] = useState<boolean>(settings.forceProxy);
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>(settings.accentTheme);
  const [testState, setTestState] = useState<TestState>({ kind: 'idle' });
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const dragControls = useDragControls();

  const stopHold = useCallback((reset: boolean) => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHolding(false);
    if (reset) {
      setHoldProgress(0);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopHold(true);
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setBackendUrl(settings.backendUrl);
    setApiKey(settings.apiKey);
    setDefaultQuality(settings.defaultQuality);
    setDefaultMode(settings.defaultMode);
    setAudioFormat(settings.audioFormat);
    setAudioBitrate(settings.audioBitrate);
    setFilenameStyle(settings.filenameStyle);
    setForceProxy(settings.forceProxy);
    setAccentTheme(settings.accentTheme);
    setTestState({ kind: 'idle' });
    setClearedNotice(false);
    stopHold(true);

    const frame = window.requestAnimationFrame(() => {
      urlInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, settings, stopHold]);

  const handleCancel = useCallback(() => {
    document.documentElement.setAttribute('data-accent', settings.accentTheme || 'sholix');
    onClose();
  }, [onClose, settings.accentTheme]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCancel, isOpen]);

  useEffect(() => {
    return () => stopHold(true);
  }, [stopHold]);

  const startHoldToClear = () => {
    if (historyCount === 0 || isHolding) {
      return;
    }
    setClearedNotice(false);
    setIsHolding(true);
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - holdStartRef.current;
      const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(ratio);

      if (ratio >= 1) {
        stopHold(false);
        setHoldProgress(0);
        onClearHistory();
        setClearedNotice(true);
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(step);
    };

    holdRafRef.current = window.requestAnimationFrame(step);
  };

  const handleHoldKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      startHoldToClear();
    }
  };

  const handleHoldKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stopHold(true);
    }
  };

  const handleTestConnection = async () => {
    setTestState({ kind: 'testing' });
    try {
      const health = await checkHealth({ backendUrl, apiKey });
      const versionLabel = health.ytdlp_version ? `yt-dlp ${health.ytdlp_version}` : 'yt-dlp aktif';
      const ffmpegLabel = health.ffmpeg_available ? 'FFmpeg siap' : 'FFmpeg tidak terdeteksi';
      setTestState({
        kind: 'ok',
        message: `Terhubung (${health.status}): ${versionLabel}, ${ffmpegLabel}.`,
      });
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Gagal terhubung ke backend. Cek URL tunnel Colab lalu coba lagi.';
      setTestState({ kind: 'error', message });
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSave({
      backendUrl,
      apiKey,
      defaultQuality,
      defaultMode,
      audioFormat,
      audioBitrate,
      filenameStyle,
      forceProxy,
      accentTheme,
    });
    onClose();
  };

  const handleSelectAccent = (nextAccent: AccentThemeId) => {
    setAccentTheme(nextAccent);
    document.documentElement.setAttribute('data-accent', nextAccent);
  };

  const bitrateInactive = audioFormat === 'best' || audioFormat === 'wav';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.25, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              handleCancel();
            }
          }}
        >
          <motion.div
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={(_event, info) => {
              if (info.offset.y > 90 || info.velocity.y > 450) {
                handleCancel();
              }
            }}
            initial={{ y: 40, scale: 0.98 }}
            animate={{
              y: 0,
              scale: 1,
              transition: { type: 'spring', stiffness: 400, damping: 27, mass: 0.85 },
            }}
            exit={{
              opacity: 0,
              y: 28,
              scale: 0.98,
              transition: { duration: 0.15, ease: 'easeIn' },
            }}
            className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0"
          >
            <div
              onPointerDown={(event) => dragControls.start(event)}
              className="shrink-0 touch-none border-b border-[var(--border-soft)] px-5 pb-3.5 pt-2.5 sm:px-6 sm:pt-4"
            >
              <div className="mb-2 flex justify-center sm:hidden" aria-hidden="true">
                <span className="h-1.5 w-10 rounded-full bg-[var(--border-default)]" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <h2 id="settings-modal-title" className="text-lg font-bold text-[var(--text-primary)]">
                  Pengaturan & Preset
                </h2>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={handleCancel}
                  aria-label="Tutup Pengaturan"
                  className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <CloseIcon className="h-5 w-5" />
                </motion.button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
              {canInstallPwa && onInstallPwa && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--bg-ground)] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Instal Aplikasi PWA
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Tambahkan SHOLIX ke layar utama HP atau desktop untuk akses cepat.
                    </p>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={onInstallPwa}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                  >
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                    Instal App
                  </motion.button>
                </div>
              )}

              <div>
                <label
                  htmlFor="settings-backend-url"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Backend Base URL
                </label>
                <input
                  ref={urlInputRef}
                  id="settings-backend-url"
                  type="url"
                  inputMode="url"
                  spellCheck={false}
                  placeholder="https://nama-space.hf.space"
                  value={backendUrl}
                  onChange={(e) => {
                    setBackendUrl(e.target.value);
                    setTestState({ kind: 'idle' });
                  }}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 font-mono-tabular text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                />
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Tempel URL backend (Hugging Face Spaces / tunnel Colab) tanpa garis miring di akhir, atau alamat lokal{' '}
                  <span className="font-mono-tabular">http://127.0.0.1:8000</span>.
                </p>
              </div>

              <div>
                <label
                  htmlFor="settings-api-key"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  API Key (Opsional)
                </label>
                <div className="flex gap-2">
                  <input
                    id="settings-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Opsional, jika pakai Key"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 font-mono-tabular text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                  />
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    className="min-h-[46px] shrink-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-ground)]"
                  >
                    {showApiKey ? 'Sembunyikan' : 'Lihat'}
                  </motion.button>
                </div>
              </div>

              <div className="space-y-2">
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => void handleTestConnection()}
                  disabled={testState.kind === 'testing'}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-ground)] disabled:opacity-60"
                >
                  <RefreshIcon className="h-4 w-4" />
                  <span>{testState.kind === 'testing' ? 'Menguji koneksi...' : 'Tes Koneksi'}</span>
                </motion.button>

                {testState.kind === 'ok' && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] p-3 text-xs font-semibold text-[var(--status-ok-fg)]"
                  >
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{testState.message}</span>
                  </div>
                )}

                {testState.kind === 'error' && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-xs font-semibold text-[var(--status-err-fg)]"
                  >
                    <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{testState.message}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settings-default-mode"
                    className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Mode Bawaan
                  </label>
                  <select
                    id="settings-default-mode"
                    value={defaultMode}
                    onChange={(e) => setDefaultMode(e.target.value as MediaMode)}
                    className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                  >
                    {MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settings-default-quality"
                    className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Kualitas Bawaan
                  </label>
                  <select
                    id="settings-default-quality"
                    value={defaultQuality}
                    onChange={(e) => setDefaultQuality(e.target.value as DefaultQuality)}
                    className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                  >
                    {QUALITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settings-audio-format"
                    className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Format Audio Bawaan
                  </label>
                  <select
                    id="settings-audio-format"
                    value={audioFormat}
                    onChange={(e) => setAudioFormat(e.target.value as AudioFormat)}
                    className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                  >
                    {AUDIO_FORMAT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settings-audio-bitrate"
                    className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Bitrate Audio
                  </label>
                  <select
                    id="settings-audio-bitrate"
                    value={audioBitrate}
                    disabled={bitrateInactive}
                    onChange={(e) => setAudioBitrate(e.target.value as AudioBitrate)}
                    className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)] disabled:opacity-55"
                  >
                    {AUDIO_BITRATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-filename-style"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Gaya Nama File
                </label>
                <select
                  id="settings-filename-style"
                  value={filenameStyle}
                  onChange={(e) => setFilenameStyle(e.target.value as FilenameStyle)}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                >
                  {FILENAME_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-3">
                <div>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    Tema Aksen Warna (60-30-10)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pilih warna aksen untuk tombol utama, tab aktif, dan cincin fokus.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Pilih tema aksen warna"
                  className="flex flex-wrap gap-2.5"
                >
                  {ACCENT_PRESETS.map((preset) => {
                    const selected = accentTheme === preset.id;
                    const swatchColor = settings.theme === 'dark' ? preset.darkHex : preset.lightHex;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`Aksen ${preset.label}`}
                        title={preset.label}
                        onClick={() => handleSelectAccent(preset.id)}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            background: preset.secondaryHex
                              ? `linear-gradient(135deg, ${swatchColor} 62%, ${preset.secondaryHex} 62%)`
                              : swatchColor,
                          }}
                          className={`inline-block h-5 w-5 shrink-0 rounded-full border border-black/15 ${
                            selected ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''
                          }`}
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5">
                <div className="min-w-0">
                  <span
                    id="settings-force-proxy-label"
                    className="block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Selalu unduh lewat server (Force Proxy)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Matikan untuk mengizinkan redirect langsung dari CDN agar unduhan lebih cepat.
                  </p>
                </div>
                <SquashToggle
                  id="settings-force-proxy"
                  checked={forceProxy}
                  ariaLabelledBy="settings-force-proxy-label"
                  onToggle={() => setForceProxy((prev) => !prev)}
                />
              </div>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Riwayat Unduhan Lokal
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {clearedNotice
                        ? 'Semua riwayat lokal telah dibersihkan.'
                        : historyCount === 0
                          ? 'Tidak ada riwayat tersimpan di perangkat ini.'
                          : `${historyCount} entri tersimpan. Tahan 1.2 detik untuk menghapus.`}
                    </p>
                  </div>

                  <motion.button
                    whileTap={{ scale: historyCount === 0 ? 1 : 0.96 }}
                    type="button"
                    disabled={historyCount === 0}
                    onPointerDown={startHoldToClear}
                    onPointerUp={() => stopHold(true)}
                    onPointerLeave={() => stopHold(true)}
                    onPointerCancel={() => stopHold(true)}
                    onKeyDown={handleHoldKeyDown}
                    onKeyUp={handleHoldKeyUp}
                    aria-label="Tahan 1,2 detik untuk membersihkan semua riwayat"
                    className="relative inline-flex min-h-[44px] select-none items-center gap-1.5 overflow-hidden rounded-xl border border-[var(--status-err-fg)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--status-err-fg)] disabled:opacity-45"
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        transform: `scaleX(${holdProgress})`,
                        transition: isHolding ? 'none' : 'transform 200ms ease-out',
                      }}
                      className="pointer-events-none absolute inset-0 origin-left bg-[var(--status-err-bg)]"
                    />
                    <TrashIcon className="relative z-[1] h-4 w-4" />
                    <span className="relative z-[1]">
                      {isHolding ? 'Tahan terus...' : 'Tahan untuk Bersihkan'}
                    </span>
                  </motion.button>
                </div>
              </div>
              </div>

              <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-3.5 sm:flex-row sm:justify-end sm:px-6">
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={handleCancel}
                  className="min-h-[46px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  Batal
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="submit"
                  className="min-h-[46px] rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Simpan Pengaturan
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
