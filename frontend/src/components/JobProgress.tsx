import type { ActiveJobPhase, ActiveJobState } from '../hooks/useDownloadJob';
import { formatFilesize } from '../utils/formatters';
import { AlertIcon, CheckIcon, CloseIcon } from './Icons';

interface JobProgressProps {
  job: ActiveJobState;
  onReset: () => void;
  onRetry?: () => void;
}

const PHASE_LABELS: Record<Exclude<ActiveJobPhase, 'idle'>, string> = {
  inspecting: 'Menganalisis',
  downloading: 'Mengunduh',
  processing: 'Memproses',
  saving: 'Menyimpan ke perangkat',
  ready: 'Siap disimpan',
  error: 'Gagal mengunduh',
};

export function JobProgress({ job, onReset, onRetry }: JobProgressProps) {
  if (job.phase === 'idle') {
    return null;
  }

  const label = PHASE_LABELS[job.phase];
  const isError = job.phase === 'error';
  const isReady = job.phase === 'ready';
  const percent = Math.max(0, Math.min(100, Math.round(job.progress)));
  const sizeLabel = formatFilesize(job.filesize);

  return (
    <section
      aria-live="polite"
      aria-label="Status progres unduhan"
      className={`rounded-xl border p-4 sm:p-5 ${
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
          {isReady && <CheckIcon className="mt-0.5 h-5 w-5 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-bold">{label}</p>
            {job.title && (
              <p className="truncate text-xs opacity-90">{job.title}</p>
            )}
          </div>
        </div>

        {(isError || isReady) && (
          <button
            type="button"
            onClick={onReset}
            aria-label="Tutup panel status unduhan"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg hover:bg-black/10"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {!isError && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold font-mono-tabular">
            <span>{percent}%</span>
            <span>
              {job.speed
                ? job.speed
                : isReady && sizeLabel
                  ? sizeLabel
                  : job.phase === 'processing'
                    ? 'FFmpeg merge / konversi'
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
            <div
              className="h-full rounded-md bg-[var(--accent)] transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      {isReady && job.filename && (
        <p className="mt-3 break-all text-xs font-medium">
          File dikirim: <span className="font-mono-tabular font-semibold">{job.filename}</span>
        </p>
      )}

      {isError && (
        <div className="mt-2 space-y-3">
          <p className="break-words text-sm">{job.error || 'Terjadi kesalahan saat mengunduh.'}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] rounded-lg border border-current px-4 text-xs font-bold hover:opacity-85"
            >
              Coba Unduh Lagi
            </button>
          )}
        </div>
      )}
    </section>
  );
}
