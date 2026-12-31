import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';

interface TasbihStorageState {
  count: number;
  cycles: number;
  totalCount: number;
  target: number; // 0 = bebas
  phrase: string;
  vibrate: boolean;
}

const STORAGE_KEY = 'uld_tasbih_v1';
const PHRASES = ['Subhanallah', 'Alhamdulillah', 'Allahu Akbar', 'Astaghfirullah'] as const;
const TARGET_PRESETS = [33, 99, 100, 0] as const;

function loadTasbihState(): TasbihStorageState {
  const defaults: TasbihStorageState = {
    count: 0,
    cycles: 0,
    totalCount: 0,
    target: 33,
    phrase: 'Subhanallah',
    vibrate: true,
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<TasbihStorageState>;
    return {
      count: typeof parsed.count === 'number' && parsed.count >= 0 ? parsed.count : 0,
      cycles: typeof parsed.cycles === 'number' && parsed.cycles >= 0 ? parsed.cycles : 0,
      totalCount: typeof parsed.totalCount === 'number' && parsed.totalCount >= 0 ? parsed.totalCount : 0,
      target: typeof parsed.target === 'number' && parsed.target >= 0 ? parsed.target : 33,
      phrase: typeof parsed.phrase === 'string' && parsed.phrase.trim() ? parsed.phrase : 'Subhanallah',
      vibrate: typeof parsed.vibrate === 'boolean' ? parsed.vibrate : true,
    };
  } catch {
    return defaults;
  }
}

export default function DigitalTasbihTool() {
  const [state, setState] = useState<TasbihStorageState>(() => loadTasbihState());
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues safely.
    }
  }, [state]);

  const handleTap = () => {
    setConfirmReset(false);
    setState((prev) => {
      const nextRaw = prev.count + 1;
      const reachedTarget = prev.target > 0 && nextRaw >= prev.target;
      if (prev.vibrate && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(reachedTarget ? [45, 40, 45] : 22);
      }
      return {
        ...prev,
        count: reachedTarget ? 0 : nextRaw,
        cycles: reachedTarget ? prev.cycles + 1 : prev.cycles,
        totalCount: prev.totalCount + 1,
      };
    });
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setState((prev) => ({ ...prev, count: 0, cycles: 0, totalCount: 0 }));
    setConfirmReset(false);
  };

  const progressPct =
    state.target > 0 ? Math.min(100, Math.round((state.count / state.target) * 100)) : 0;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col items-center justify-between gap-5 p-6 lg:col-span-7">
        <p className="mx-auto w-fit rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-4 py-1.5 text-sm font-bold text-[var(--text-primary)]">
          {state.phrase}
        </p>

        <div className="flex w-full max-w-sm flex-col items-center gap-3">
          <div className="text-center">
            <p
              aria-live="polite"
              className="font-mono-tabular text-5xl font-bold tracking-tight text-[var(--text-primary)] sm:text-6xl"
            >
              {state.count}
            </p>
            <p className="font-mono-tabular mt-1.5 text-sm text-[var(--text-secondary)]">
              {state.target > 0 ? `Target ${state.target} (${progressPct}%)` : 'Mode bebas tanpa batas'}
            </p>
          </div>

          {state.target > 0 && (
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                style={{ width: `${progressPct}%` }}
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
              />
            </div>
          )}
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 520, damping: 28 }}
          type="button"
          onClick={handleTap}
          aria-label={`Tambah hitungan dzikir ${state.phrase}, hitungan saat ini ${state.count}`}
          className="flex min-h-[120px] w-full max-w-sm select-none flex-col items-center justify-center rounded-2xl bg-[var(--accent)] px-6 py-5 text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          <span className="text-lg font-bold">Ketuk untuk Menghitung</span>
          <span className="mt-1 text-xs opacity-90">Progres tersimpan otomatis di perangkat</span>
        </motion.button>

        <div className="grid w-full max-w-sm grid-cols-2 gap-3 text-center">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Putaran Selesai</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--text-primary)]">
              {state.cycles}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Total Dzikir</p>
            <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--text-primary)]">
              {state.totalCount}
            </p>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-6 lg:col-span-5">
        <div className="space-y-5">
          <div>
            <span className="mb-2.5 block text-sm font-semibold text-[var(--text-primary)]">
              Bacaan Dzikir
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {PHRASES.map((phrase) => {
                const active = state.phrase === phrase;
                return (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, phrase }))}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {phrase}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <span className="mb-2.5 block text-sm font-semibold text-[var(--text-primary)]">
              Target Hitungan
            </span>
            <div className="grid grid-cols-4 gap-2.5">
              {TARGET_PRESETS.map((target) => {
                const active = state.target === target;
                return (
                  <button
                    key={target}
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        target,
                        count: target > 0 && prev.count >= target ? 0 : prev.count,
                      }))
                    }
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {target === 0 ? 'Bebas' : target}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={state.vibrate}
            onClick={() => setState((prev) => ({ ...prev, vibrate: !prev.vibrate }))}
            className={`min-h-[46px] w-full rounded-xl border px-4 text-sm font-semibold transition-colors ${
              state.vibrate
                ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
            }`}
          >
            Getar Haptic saat Ketuk: {state.vibrate ? 'Aktif' : 'Nonaktif'}
          </button>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleReset}
              className={`inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition-colors ${
                confirmReset
                  ? 'border-[var(--status-err-fg)] bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{confirmReset ? 'Ketuk Lagi untuk Reset Semua' : 'Reset Hitungan'}</span>
            </button>

            {confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[46px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)]"
              >
                Batal
              </button>
            )}
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
