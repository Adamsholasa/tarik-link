import { useState, type FormEvent } from 'react';

import type { MediaMode } from '../types/api';
import { extractFirstHttpUrl } from '../utils/formatters';
import { AlertIcon, CloseIcon, PasteIcon, SearchIcon } from './Icons';

export type QuickTabId = 'auto' | 'video' | 'audio' | 'media';

const QUICK_TABS: ReadonlyArray<{ id: QuickTabId; label: string }> = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'media', label: 'Gambar/File' },
];

export function modeToQuickTab(mode: MediaMode): QuickTabId {
  if (mode === 'gallery' || mode === 'direct') {
    return 'media';
  }
  return mode;
}

interface UrlInputCardProps {
  url: string;
  activeTab: QuickTabId;
  isInspecting: boolean;
  inspectError: string | null;
  errorNeedsSettings: boolean;
  onUrlChange: (value: string) => void;
  onTabChange: (tab: QuickTabId) => void;
  onSubmitInspect: () => void;
  onOpenSettings: () => void;
}

export function UrlInputCard({
  url,
  activeTab,
  isInspecting,
  inspectError,
  errorNeedsSettings,
  onUrlChange,
  onTabChange,
  onSubmitInspect,
  onOpenSettings,
}: UrlInputCardProps) {
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);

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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPasteNotice(null);
    onSubmitInspect();
  };

  return (
    <section
      aria-labelledby="url-input-heading"
      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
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
            <div className="relative min-w-0 flex-1">
              <input
                id="media-url-input"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://www.tiktok.com/... atau https://youtu.be/..."
                value={url}
                onChange={(e) => {
                  setPasteNotice(null);
                  onUrlChange(e.target.value);
                }}
                disabled={isInspecting}
                className="min-h-[48px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] py-2.5 pl-3.5 pr-11 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] disabled:opacity-60"
              />
              {url.length > 0 && !isInspecting && (
                <button
                  type="button"
                  onClick={() => onUrlChange('')}
                  aria-label="Hapus isi kolom tautan"
                  className="absolute right-1 top-1/2 inline-flex h-[40px] w-[40px] -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handlePaste()}
              disabled={isInspecting}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-ground)] active:scale-[0.99] disabled:opacity-60"
            >
              <PasteIcon className="h-4 w-4" />
              <span>Paste</span>
            </button>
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
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {QUICK_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  disabled={isInspecting}
                  onClick={() => onTabChange(tab.id)}
                  className={`min-h-[44px] rounded-lg border px-3 text-sm font-semibold transition-colors disabled:opacity-60 ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:border-[var(--border-default)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={isInspecting || !url.trim()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-base font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-50"
        >
          <SearchIcon className="h-5 w-5" />
          <span>{isInspecting ? 'Menganalisis tautan...' : 'Cek Link'}</span>
        </button>

        {inspectError && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3.5 text-sm text-[var(--status-err-fg)] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="min-w-0 break-words font-medium">{inspectError}</p>
            </div>
            {errorNeedsSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] shrink-0 rounded-lg border border-current px-3.5 text-xs font-bold hover:opacity-85"
              >
                Buka Pengaturan
              </button>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
