import { useState } from 'react';

import type { HistoryItem } from '../types/api';
import { formatFilesize, formatRelativeTime } from '../utils/formatters';
import { CheckIcon, CopyIcon, TrashIcon } from './Icons';

interface HistoryListProps {
  items: HistoryItem[];
  onReuseUrl: (url: string) => void;
  onRemoveItem: (id: string) => void;
}

export function HistoryList({ items, onReuseUrl, onRemoveItem }: HistoryListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (item: HistoryItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current));
      }, 2000);
    } catch {
      // Fallback: fill the input so user still has quick access to the URL.
      onReuseUrl(item.url);
    }
  };

  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="history-heading" className="text-base font-bold text-[var(--text-primary)]">
          Riwayat Lokal
        </h2>
        <span className="font-mono-tabular text-xs font-medium text-[var(--text-secondary)]">
          {items.length} item
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-4 text-sm text-[var(--text-secondary)]">
          <p className="font-semibold text-[var(--text-primary)]">Belum ada riwayat unduhan.</p>
          <p className="mt-1">
            Tempel tautan publik di atas, pilih kualitas, lalu unduh. Riwayat tersimpan hanya di
            perangkat ini.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const sizeText = formatFilesize(item.filesize);
            const timeText = formatRelativeTime(item.downloadedAt);
            const isCopied = copiedId === item.id;

            return (
              <li
                key={item.id}
                className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">{item.platform}</span>
                    <span>· {item.formatLabel}</span>
                    {sizeText && <span className="font-mono-tabular">· {sizeText}</span>}
                    {timeText && <span>· {timeText}</span>}
                  </p>
                  <p className="mt-1 truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {item.url}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:flex-none"
                  >
                    {isCopied ? (
                      <>
                        <CheckIcon className="h-4 w-4 text-[var(--status-ok-fg)]" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="h-4 w-4" />
                        <span>Salin URL</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onReuseUrl(item.url)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:flex-none"
                  >
                    Pakai Lagi
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={`Hapus riwayat ${item.title}`}
                    className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--status-err-fg)] transition-colors hover:border-[var(--status-err-fg)] hover:bg-[var(--status-err-bg)]"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
