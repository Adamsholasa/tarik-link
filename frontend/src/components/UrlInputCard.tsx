import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';

import type { MediaMode } from '../types/api';
import { extractFirstHttpUrl } from '../utils/formatters';
import { AlertIcon, CheckIcon, CloseIcon, DownloadIcon, PasteIcon, SearchIcon } from './Icons';
import { SpotlightCard } from './MotionPrimitives';

export type QuickTabId = 'auto' | 'audio' | 'mute' | 'media';

const QUICK_TABS: ReadonlyArray<{ id: QuickTabId; label: string }> = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'audio', label: 'Audio' },
  { id: 'mute', label: 'Mute' },
  { id: 'media', label: 'Gambar/File' },
];

export function modeToQuickTab(mode: MediaMode): QuickTabId {
  if (mode === 'gallery' || mode === 'direct') {
    return 'media';
  }
  if (mode === 'audio' || mode === 'mute') {
    return mode;
  }
  return 'auto';
}

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

interface UrlInputCardProps {
  url: string;
  activeTab: QuickTabId;
  isInspecting: boolean;
  isQuickBusy: boolean;
  inspectError: string | null;
  errorNeedsSettings: boolean;
  shakeKey: number;
  onUrlChange: (value: string) => void;
  onTabChange: (tab: QuickTabId) => void;
  onSubmitInspect: () => void;
  onQuickDownload: (targetUrl: string) => void;
  onOpenSettings: () => void;
}

export function UrlInputCard({
  url,
  activeTab,
  isInspecting,
  isQuickBusy,
  inspectError,
  errorNeedsSettings,
  shakeKey,
  onUrlChange,
  onTabChange,
  onSubmitInspect,
  onQuickDownload,
  onOpenSettings,
}: UrlInputCardProps) {
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [localShakeKey, setLocalShakeKey] = useState(0);

  const hasValidUrl = useMemo(() => isValidHttpUrl(url), [url]);
  const isLocked = isInspecting || isQuickBusy;

  const handlePaste = async () => {
    setPasteNotice(null);
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setPasteNotice('Browser belum mengizinkan baca clipboard. Tempel manual di kolom tautan.');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = extractFirstHttpUrl(text);
      if (!cleaned) {
        setPasteNotice('Clipboard masih kosong.');
        return;
      }
      onUrlChange(cleaned);
    } catch {
      setPasteNotice('Izin clipboard ditolak. Ketuk kolom tautan lalu tempel manual.');
    }
  };

  const handlePasteAndDownload = async () => {
    setPasteNotice(null);
    let candidate = url.trim();

    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        const clipText = await navigator.clipboard.readText();
        const extracted = extractFirstHttpUrl(clipText);
        if (isValidHttpUrl(extracted)) {
          candidate = extracted;
          onUrlChange(extracted);
        }
      } catch {
        // Fallback to existing URL in input if clipboard permission is unavailable.
      }
    }

    if (!isValidHttpUrl(candidate)) {
      setLocalShakeKey((prev) => prev + 1);
      setPasteNotice('Tempel tautan http/https yang valid terlebih dahulu.');
      return;
    }

    onQuickDownload(candidate);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPasteNotice(null);
    if (!isValidHttpUrl(url)) {
      setLocalShakeKey((prev) => prev + 1);
    }
    onSubmitInspect();
  };

  const combinedShake = shakeKey + localShakeKey;

  return (
    <SpotlightCard aria-labelledby="url-input-heading" className="p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2
          id="url-input-heading"
          className="text-base font-bold text-[var(--text-primary)] sm:text-lg"
        >
          Tempel Tautan
        </h2>
        <span className="text-xs text-[var(--text-secondary)]">
          TikTok, YouTube, IG, X, atau link file
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="media-url-input"
            className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
          >
            Alamat URL publik
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <motion.div
              key={combinedShake}
              initial={false}
              animate={
                combinedShake > 0
                  ? { x: [0, -6, 6, -5, 5, -2, 0] }
                  : { x: 0 }
              }
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              className="relative min-w-0 flex-1"
            >
              <input
                id="media-url-input"
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://www.tiktok.com/... atau https://youtu.be/..."
                value={url}
                onChange={(e) => {
                  setPasteNotice(null);
                  onUrlChange(e.target.value);
                }}
                disabled={isLocked}
                className={`min-h-[48px] w-full rounded-xl border bg-[var(--bg-surface)] py-2.5 pl-3.5 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] disabled:opacity-60 ${
                  hasValidUrl
                    ? 'border-[var(--status-ok-fg)] pr-20'
                    : url.length > 0
                      ? 'border-[var(--border-default)] pr-12'
                      : 'border-[var(--border-default)] pr-3.5'
                }`}
              />

              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                {hasValidUrl && (
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                    title="Format URL valid"
                    aria-label="Format URL valid"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                  >
                    <CheckIcon className="h-3.5 w-3.5" />
                  </motion.span>
                )}

                {url.length > 0 && !isLocked && (
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => onUrlChange('')}
                    aria-label="Hapus isi kolom tautan"
                    className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <CloseIcon className="h-4 w-4" />
                  </motion.button>
                )}
              </div>
            </motion.div>

            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              type="button"
              onClick={() => void handlePaste()}
              disabled={isLocked}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-ground)] disabled:opacity-60"
            >
              <PasteIcon className="h-4 w-4" />
              <span>Paste</span>
            </motion.button>
          </div>
          {pasteNotice && (
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]" role="status">
              {pasteNotice}
            </p>
          )}
        </div>

        <div>
          <span
            id="mode-tablist-label"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
          >
            Mode unduhan
          </span>
          <div
            role="tablist"
            aria-labelledby="mode-tablist-label"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-1 sm:grid-cols-4"
          >
            {QUICK_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <motion.button
                  key={tab.id}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  disabled={isLocked}
                  onClick={() => onTabChange(tab.id)}
                  className={`relative min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-60 ${
                    selected
                      ? 'text-[var(--accent-ink)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="mode-tab-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-[var(--accent)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-[1]">{tab.label}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.3fr_1fr]">
          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="submit"
            disabled={isLocked}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-base font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <SearchIcon className="h-5 w-5" />
            <span>{isInspecting ? 'Menganalisis...' : 'Cek Link'}</span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="button"
            disabled={isLocked}
            onClick={() => void handlePasteAndDownload()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <DownloadIcon className="h-4 w-4" />
            <span>{isQuickBusy ? 'Memproses...' : 'Paste & Unduh'}</span>
          </motion.button>
        </div>

        {inspectError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3.5 text-sm text-[var(--status-err-fg)] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="min-w-0 break-words font-medium">{inspectError}</p>
            </div>
            {errorNeedsSettings && (
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] shrink-0 rounded-lg border border-current px-3.5 text-xs font-bold hover:opacity-85"
              >
                Buka Pengaturan
              </motion.button>
            )}
          </motion.div>
        )}
      </form>
    </SpotlightCard>
  );
}
