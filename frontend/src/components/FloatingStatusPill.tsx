import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

import type { ActiveJobPhase, ActiveJobState } from '../hooks/useDownloadJob';
import { AlertIcon } from './Icons';
import { AnimatedCheckmark, RollingPercent } from './MotionPrimitives';

interface FloatingStatusPillProps {
  job: ActiveJobState;
}

const PILL_LABELS: Record<Exclude<ActiveJobPhase, 'idle'>, string> = {
  inspecting: 'Menyiapkan',
  downloading: 'Mengunduh',
  processing: 'Memproses',
  downloading_to_device: 'Transfer file',
  ready: 'Unduhan siap',
  error: 'Gagal unduh',
};

export function FloatingStatusPill({ job }: FloatingStatusPillProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (job.phase === 'idle') {
      setVisible(false);
      return;
    }
    setVisible(true);
    if (job.phase === 'ready' || job.phase === 'error') {
      const timer = window.setTimeout(() => {
        setVisible(false);
      }, 2400);
      return () => window.clearTimeout(timer);
    }
  }, [job.phase]);

  const showPill = visible && job.phase !== 'idle';
  const label = job.phase !== 'idle' ? PILL_LABELS[job.phase] : '';
  const isError = job.phase === 'error';
  const isReady = job.phase === 'ready';

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[68px] z-30 flex justify-center px-4"
    >
      <AnimatePresence>
        {showPill && (
          <motion.div
            layout
            initial={{ opacity: 0, y: -16, scale: 0.88 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className={`pointer-events-auto inline-flex max-w-[92vw] items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-bold shadow-lg ${
              isError
                ? 'border-[var(--status-err-fg)] bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
                : isReady
                  ? 'border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            {isReady ? (
              <AnimatedCheckmark className="h-4 w-4 shrink-0" />
            ) : isError ? (
              <AlertIcon className="h-4 w-4 shrink-0" />
            ) : (
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)]" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
              </span>
            )}

            <span className="truncate">{label}</span>

            {!isError && !isReady && (
              <RollingPercent value={job.progress} className="text-[var(--accent)]" />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
