import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

import type { HistoryItem } from '../types/api';
import { formatFilesize, formatRelativeTime } from '../utils/formatters';
import { CheckIcon, CopyIcon, TrashIcon } from './Icons';
import { SpotlightCard } from './MotionPrimitives';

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
      onReuseUrl(item.url);
    }
  };

  return (
    <SpotlightCard as="div" aria-labelledby="history-heading" className="p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="history-heading" className="text-base font-bold text-[var(--text-primary)]">
          Riwayat Lokal
        </h2>
        <span className="font-mono-tabular text-xs font-medium text-[var(--text-secondary)]">
          {items.length} item
        </span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {items.length === 0 ? (
          <motion.div
            key="history-empty"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-4 text-sm text-[var(--text-secondary)]"
          >
            <p className="font-semibold text-[var(--text-primary)]">Belum ada riwayat unduhan.</p>
            <p className="mt-1">
              Tempel tautan publik di atas, pilih kualitas, lalu unduh. Riwayat tersimpan hanya di
              perangkat ini.
            </p>
          </motion.div>
        ) : (
          <motion.ul
            key="history-items"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-3"
          >
            <AnimatePresence initial={true}>
              {items.map((item, index) => {
                const sizeText = formatFilesize(item.filesize);
                const timeText = formatRelativeTime(item.downloadedAt);
                const isCopied = copiedId === item.id;

                return (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: {
                        duration: 0.22,
                        delay: Math.min(index, 8) * 0.04,
                        ease: 'easeOut',
                      },
                    }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      marginTop: 0,
                      marginBottom: 0,
                      paddingTop: 0,
                      paddingBottom: 0,
                      overflow: 'hidden',
                      transition: { duration: 0.2, ease: 'easeIn' },
                    }}
                    className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3"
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
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:flex-none"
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
                      </motion.button>

                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => onReuseUrl(item.url)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:flex-none"
                      >
                        Pakai Lagi
                      </motion.button>

                      <motion.button
                        whileTap={{ scale: 0.94 }}
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Hapus riwayat ${item.title}`}
                        className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--status-err-fg)] transition-colors hover:border-[var(--status-err-fg)] hover:bg-[var(--status-err-bg)]"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </motion.button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
        )}
      </AnimatePresence>
    </SpotlightCard>
  );
}
