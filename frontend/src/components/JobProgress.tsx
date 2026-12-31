import { AnimatePresence, motion } from 'framer-motion';

import type { ActiveJobPhase, ActiveJobState } from '../hooks/useDownloadJob';
import { formatFilesize } from '../utils/formatters';
import { AlertIcon, CloseIcon } from './Icons';
import { AnimatedCheckmark, RollingPercent } from './MotionPrimitives';

interface JobProgressProps {
  job: ActiveJobState;
  onReset: () => void;
  onRetry?: () => void;
  onRetryWithProxy?: () => void;
}

const PHASE_LABELS: Record<Exclude<ActiveJobPhase, 'idle'>, string> = {
  inspecting: 'Menganalisis',
  downloading: 'Mengunduh di server',
  processing: 'Memproses',
  downloading_to_device: 'Mengirim ke perangkat',
  ready: 'Siap disimpan',
  error: 'Gagal mengunduh',
};

export function JobProgress({
  job,
  onReset,
  onRetry,
  onRetryWithProxy,
}: JobProgressProps) {
  const isError = job.phase === 'error';
  const isReady = job.phase === 'ready';
  const isRedirectReady = isReady && job.delivery === 'redirect' && Boolean(job.directUrl);
  const percent = Math.max(0, Math.min(100, Math.round(job.progress)));
  const sizeLabel = formatFilesize(job.filesize);
  const fallbackHref = isRedirectReady
    ? job.directUrl
    : !job.usesApiKey &&
        job.fileDownloadUrl &&
        (job.phase === 'ready' || job.phase === 'downloading_to_device')
      ? job.fileDownloadUrl
      : null;

  return (
    <AnimatePresence>
      {job.phase !== 'idle' && (
        <motion.section
          key="job-progress-panel"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          aria-live="polite"
          aria-label="Status progres unduhan"
          className={`rounded-2xl border p-4 sm:p-5 ${
            isError
              ? 'border-[var(--status-err-fg)] bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
              : isReady
                ? 'border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              {isError && <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />}
              {isReady && <AnimatedCheckmark className="mt-0.5 h-5 w-5 shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm font-bold">
                  {isRedirectReady ? 'Unduhan langsung dimulai' : PHASE_LABELS[job.phase]}
                </p>
                {job.title && (
                  <p className="truncate text-xs opacity-90">{job.title}</p>
                )}
              </div>
            </div>

            {(isError || isReady) && (
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={onReset}
                aria-label="Tutup panel status unduhan"
                className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl hover:bg-black/10"
              >
                <CloseIcon className="h-4 w-4" />
              </motion.button>
            )}
          </div>

          {!isError && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold font-mono-tabular">
                <RollingPercent value={percent} />
                <span>
                  {job.speed
                    ? job.speed
                    : isRedirectReady
                      ? 'Direct redirect'
                      : isReady && sizeLabel
                        ? sizeLabel
                        : job.phase === 'processing'
                          ? 'FFmpeg merge / konversi'
                          : job.phase === 'downloading_to_device'
                            ? 'Transfer lewat browser'
                            : ''}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Progres unduhan ${percent} persen`}
                className="h-2.5 w-full overflow-hidden rounded-md bg-[var(--bg-subtle)]"
              >
                <motion.div
                  className="h-full rounded-md bg-[var(--accent)]"
                  initial={false}
                  animate={{ width: `${percent}%` }}
                  transition={{ type: 'spring', stiffness: 220, damping: 28 }}
                />
              </div>
            </div>
          )}

          {isReady && job.filename && (
            <p className="mt-3 break-all text-xs font-medium">
              File dikirim: <span className="font-mono-tabular font-semibold">{job.filename}</span>
            </p>
          )}

          {(fallbackHref || isRedirectReady) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {fallbackHref && (
                <a
                  href={fallbackHref}
                  target={isRedirectReady ? '_blank' : undefined}
                  rel={isRedirectReady ? 'noopener noreferrer' : 'noopener'}
                  download={job.filename || undefined}
                  className="inline-flex min-h-[44px] items-center rounded-xl px-2.5 text-xs font-bold underline underline-offset-4 hover:opacity-80"
                >
                  Jika unduhan belum mulai, klik di sini
                </a>
              )}

              {isRedirectReady && onRetryWithProxy && (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={onRetryWithProxy}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-current px-3.5 text-xs font-bold hover:opacity-85"
                >
                  Gagal / diblokir CDN? Unduh lewat server
                </motion.button>
              )}
            </div>
          )}

          {isError && (
            <div className="mt-2 space-y-3">
              <p className="break-words text-sm">{job.error || 'Terjadi kesalahan saat mengunduh.'}</p>
              {onRetry && (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={onRetry}
                  className="min-h-[44px] rounded-xl border border-current px-4 text-xs font-bold hover:opacity-85"
                >
                  Coba Unduh Lagi
                </motion.button>
              )}
            </div>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
