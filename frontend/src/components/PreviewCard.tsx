import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

import type { ActiveJobPhase } from '../hooks/useDownloadJob';
import type { FormatOption, InspectResponse } from '../types/api';
import { formatDuration, formatFilesize } from '../utils/formatters';
import { CheckIcon, DownloadIcon } from './Icons';
import { AnimatedCheckmark, RollingPercent, SpotlightCard } from './MotionPrimitives';

interface PreviewCardProps {
  preview: InspectResponse;
  selectedFormatId: string;
  noWatermark: boolean;
  isDownloading: boolean;
  jobPhase: ActiveJobPhase;
  jobProgress: number;
  onSelectFormat: (formatId: string) => void;
  onToggleNoWatermark: (next: boolean) => void;
  onStartDownload: () => void;
}

export function PreviewCard({
  preview,
  selectedFormatId,
  noWatermark,
  isDownloading,
  jobPhase,
  jobProgress,
  onSelectFormat,
  onToggleNoWatermark,
  onStartDownload,
}: PreviewCardProps) {
  const [thumbFailed, setThumbFailed] = useState(false);

  const durationText = formatDuration(preview.duration);
  const isTikTok = preview.platform.toLowerCase().includes('tiktok');
  const pickerItems = preview.picker_items ?? [];
  const hasPickerGrid = pickerItems.length > 1;
  const selectedFormat: FormatOption | undefined =
    preview.formats.find((f) => f.format_id === selectedFormatId) ?? preview.formats[0];

  const isDone = jobPhase === 'ready';
  const buttonStateKey = isDone
    ? 'done'
    : isDownloading
      ? 'busy'
      : 'idle';

  const idleButtonLabel = hasPickerGrid
    ? `Unduh Semua (${pickerItems.length} item, .zip)`
    : 'Unduh Sekarang';

  return (
    <SpotlightCard aria-labelledby="preview-heading" className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="preview-heading" className="text-sm font-bold text-[var(--text-secondary)]">
          Pratinjau Media
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--text-primary)]">
            {preview.platform}
          </span>
          {durationText && (
            <span className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 py-1 font-mono-tabular text-[var(--text-primary)]">
              {durationText}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr] sm:items-start">
        <div className="aspect-video w-full overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] sm:aspect-[4/3]">
          {preview.thumbnail && !thumbFailed ? (
            <img
              src={preview.thumbnail}
              alt={`Thumbnail ${preview.title}`}
              width={400}
              height={300}
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-3 text-center text-xs font-medium text-[var(--text-secondary)]">
              Thumbnail tidak tersedia
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <h3 className="break-words text-base font-bold leading-snug text-[var(--text-primary)] sm:text-lg">
            {preview.title}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Tipe terdeteksi: <strong className="text-[var(--text-primary)]">{preview.type}</strong> · Engine:{' '}
            <span className="font-mono-tabular">{preview.engine}</span>
          </p>
        </div>
      </div>

      {hasPickerGrid ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              Picker Galeri ({pickerItems.length} media)
            </span>
            {preview.picker_audio_url && (
              <a
                href={preview.picker_audio_url}
                target="_blank"
                rel="noopener noreferrer"
                download={preview.picker_audio_filename || 'audio.mp3'}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <DownloadIcon className="h-4 w-4" />
                <span>Unduh Audio Latar</span>
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {pickerItems.map((item) => (
              <div
                key={item.index}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)]"
              >
                <div className="relative aspect-square w-full bg-[var(--bg-subtle)]">
                  {item.thumb ? (
                    <img
                      src={item.thumb}
                      alt={`Item ${item.index} ${preview.title}`}
                      width={240}
                      height={240}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center px-2 text-center text-xs text-[var(--text-secondary)]">
                      {item.type === 'video' ? 'Video' : 'Foto'} #{item.index}
                    </div>
                  )}
                  <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white">
                    {item.type === 'video' ? 'Video' : 'Foto'} #{item.index}
                  </span>
                </div>

                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={item.filename}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                  <span>Unduh #{item.index}</span>
                </a>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {isTikTok && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
              <div className="min-w-0">
                <span id="tiktok-watermark-label" className="block text-sm font-semibold text-[var(--text-primary)]">
                  Tanpa Watermark (TikTok)
                </span>
                <p className="text-xs text-[var(--text-secondary)]">
                  {noWatermark
                    ? 'Aktif: mengunduh stream bersih tanpa watermark bawaan TikTok.'
                    : 'Nonaktif: memakai format video standar sesuai pilihan resolusi.'}
                </p>
              </div>
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                role="switch"
                aria-checked={noWatermark}
                aria-labelledby="tiktok-watermark-label"
                disabled={isDownloading}
                onClick={() => onToggleNoWatermark(!noWatermark)}
                className={`relative inline-flex h-[44px] w-[60px] shrink-0 items-center rounded-xl border p-1 transition-colors disabled:opacity-60 ${
                  noWatermark
                    ? 'border-[var(--accent)] bg-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-subtle)]'
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                  className={`block h-7 w-7 rounded-lg bg-[var(--bg-surface)] ${
                    noWatermark ? 'translate-x-5' : 'translate-x-0'
                  }`}
                  aria-hidden="true"
                />
              </motion.button>
            </div>
          )}

          <div className="mt-4">
            <span
              id="format-picker-label"
              className="mb-2 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Pilih Kualitas / Format
            </span>

            {preview.formats.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3 text-sm text-[var(--text-secondary)]">
                Tidak ada daftar format terpisah. Unduhan akan memakai kualitas terbaik yang tersedia.
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-labelledby="format-picker-label"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {preview.formats.map((opt) => {
                  const isSelected = selectedFormat?.format_id === opt.format_id;
                  const sizeText = formatFilesize(opt.filesize ?? opt.filesize_approx);
                  return (
                    <motion.button
                      key={opt.format_id}
                      whileTap={{ scale: 0.96 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isDownloading}
                      onClick={() => onSelectFormat(opt.format_id)}
                      className={`flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:opacity-60 ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-default)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{opt.label}</span>
                        <span className="block text-xs text-[var(--text-secondary)]">
                          {opt.ext.toUpperCase()}
                          {opt.resolution ? ` · ${opt.resolution}` : ''}
                          {sizeText ? ` · ~${sizeText}` : ''}
                        </span>
                      </div>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-default)] bg-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && <CheckIcon className="h-3.5 w-3.5" />}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <motion.button
        layout
        whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        type="button"
        onClick={onStartDownload}
        disabled={isDownloading}
        className={`mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-bold transition-colors disabled:opacity-85 ${
          isDone
            ? 'border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
            : isDownloading
              ? 'border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
              : 'bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {buttonStateKey === 'done' ? (
            <motion.span
              key="done"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18 }}
              className="inline-flex items-center gap-2"
            >
              <AnimatedCheckmark className="h-5 w-5" />
              <span>Unduhan Dimulai (Unduh Ulang)</span>
            </motion.span>
          ) : buttonStateKey === 'busy' ? (
            <motion.span
              key="busy"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="inline-flex items-center gap-2"
            >
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)]" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
              </span>
              <span>
                {jobPhase === 'processing'
                  ? 'Memproses media...'
                  : jobPhase === 'downloading_to_device'
                    ? 'Mengirim ke perangkat...'
                    : 'Sedang mengunduh'}
              </span>
              <RollingPercent value={jobProgress} />
            </motion.span>
          ) : (
            <motion.span
              key="idle"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="inline-flex items-center gap-2"
            >
              <DownloadIcon className="h-5 w-5" />
              <span>{idleButtonLabel}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </SpotlightCard>
  );
}
