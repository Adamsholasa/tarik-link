import { useEffect, useRef, useState } from 'react';
import { Flag, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';

type TimerTab = 'pomodoro' | 'stopwatch';
type PomodoroPhase = 'focus' | 'short' | 'long';

interface PomodoroStats {
  date: string;
  completedFocus: number;
}

interface LapEntry {
  lapNumber: number;
  lapMs: number;
  totalMs: number;
}

const STATS_KEY = 'sholix_pomodoro_stats_v1';

const PHASE_LABELS: Record<PomodoroPhase, string> = {
  focus: 'Fokus',
  short: 'Istirahat Pendek',
  long: 'Istirahat Panjang',
};

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadTodayStats(): PomodoroStats {
  const today = todayKey();
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return { date: today, completedFocus: 0 };
    const parsed = JSON.parse(raw) as Partial<PomodoroStats>;
    if (parsed.date === today && typeof parsed.completedFocus === 'number' && parsed.completedFocus >= 0) {
      return { date: today, completedFocus: parsed.completedFocus };
    }
  } catch {
    // Ignore storage read errors safely.
  }
  return { date: today, completedFocus: 0 };
}

function playGentleChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = ctx.currentTime + idx * 0.18;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.14, startAt + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.46);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Audio playback may be blocked if no user gesture or unsupported.
  }
}

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatStopwatch(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export default function PomodoroTool() {
  const [activeTab, setActiveTab] = useState<TimerTab>('pomodoro');

  // Pomodoro states
  const [phase, setPhase] = useState<PomodoroPhase>('focus');
  const [durationsMin, setDurationsMin] = useState<Record<PomodoroPhase, number>>({
    focus: 25,
    short: 5,
    long: 15,
  });
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [stats, setStats] = useState<PomodoroStats>(() => loadTodayStats());
  const [pomodoroStatus, setPomodoroStatus] = useState<string | null>(null);

  // Stopwatch states
  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [laps, setLaps] = useState<LapEntry[]>([]);
  const swStartRef = useRef<number>(0);
  const swAccumulatedRef = useRef<number>(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch {
      // Ignore quota errors cleanly.
    }
  }, [stats]);

  useEffect(() => {
    if (!pomodoroRunning) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setPomodoroRunning(false);
          if (soundEnabled) {
            playGentleChime();
          }
          if (phase === 'focus') {
            const today = todayKey();
            setStats((s) => ({
              date: today,
              completedFocus: s.date === today ? s.completedFocus + 1 : 1,
            }));
            setPomodoroStatus('Sesi fokus selesai! Saatnya istirahat sejenak.');
          } else {
            setPomodoroStatus('Waktu istirahat selesai! Siap lanjut fokus.');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [phase, pomodoroRunning, soundEnabled]);

  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now();
    const id = window.setInterval(() => {
      setSwElapsedMs(swAccumulatedRef.current + (performance.now() - swStartRef.current));
    }, 45);
    return () => {
      window.clearInterval(id);
    };
  }, [swRunning]);

  const selectPhase = (nextPhase: PomodoroPhase) => {
    setPomodoroRunning(false);
    setPomodoroStatus(null);
    setPhase(nextPhase);
    setRemainingSec(durationsMin[nextPhase] * 60);
  };

  const updateCustomDuration = (rawMin: string) => {
    const parsed = Math.min(120, Math.max(1, Number.parseInt(rawMin, 10) || 1));
    setDurationsMin((prev) => ({ ...prev, [phase]: parsed }));
    if (!pomodoroRunning) {
      setRemainingSec(parsed * 60);
    }
  };

  const resetPomodoro = () => {
    setPomodoroRunning(false);
    setPomodoroStatus(null);
    setRemainingSec(durationsMin[phase] * 60);
  };

  const totalPhaseSec = Math.max(1, durationsMin[phase] * 60);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalPhaseSec - remainingSec) / totalPhaseSec) * 100)),
  );

  const toggleStopwatch = () => {
    if (swRunning) {
      swAccumulatedRef.current += performance.now() - swStartRef.current;
      setSwElapsedMs(swAccumulatedRef.current);
      setSwRunning(false);
    } else {
      swStartRef.current = performance.now();
      setSwRunning(true);
    }
  };

  const recordLap = () => {
    const currentTotal = swRunning
      ? swAccumulatedRef.current + (performance.now() - swStartRef.current)
      : swElapsedMs;
    if (currentTotal <= 0) return;
    setLaps((prev) => {
      const prevTotal = prev.length > 0 ? prev[0].totalMs : 0;
      const lapMs = Math.max(0, currentTotal - prevTotal);
      return [
        {
          lapNumber: prev.length + 1,
          lapMs,
          totalMs: currentTotal,
        },
        ...prev,
      ];
    });
  };

  const resetStopwatch = () => {
    setSwRunning(false);
    swAccumulatedRef.current = 0;
    setSwElapsedMs(0);
    setLaps([]);
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Mode Pengatur Waktu"
        className="mx-auto flex max-w-md gap-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pomodoro'}
          onClick={() => setActiveTab('pomodoro')}
          className={`min-h-[44px] flex-1 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            activeTab === 'pomodoro'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Pomodoro Focus
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stopwatch'}
          onClick={() => setActiveTab('stopwatch')}
          className={`min-h-[44px] flex-1 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            activeTab === 'stopwatch'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Stopwatch & Lap
        </button>
      </div>

      {activeTab === 'pomodoro' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="flex flex-col items-center justify-between gap-6 p-6 lg:col-span-7">
            <div className="flex flex-wrap justify-center gap-2.5">
              {(['focus', 'short', 'long'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectPhase(key)}
                  className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors ${
                    phase === key
                      ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {PHASE_LABELS[key]} ({durationsMin[key]}m)
                </button>
              ))}
            </div>

            <div className="w-full max-w-sm space-y-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Mode Aktif: {PHASE_LABELS[phase]}
              </p>
              <p
                className="text-6xl font-extrabold tracking-tight font-mono-tabular text-[var(--text-primary)] sm:text-7xl"
                aria-live="off"
              >
                {formatMmSs(remainingSec)}
              </p>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {pomodoroStatus && (
              <p
                role="status"
                className="w-full rounded-xl border border-[var(--status-ok-fg)]/25 bg-[var(--status-ok-bg)] px-4 py-2.5 text-center text-sm font-medium text-[var(--status-ok-fg)]"
              >
                {pomodoroStatus}
              </p>
            )}

            <div className="flex w-full max-w-sm flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setPomodoroStatus(null);
                  if (remainingSec === 0) {
                    setRemainingSec(durationsMin[phase] * 60);
                  }
                  setPomodoroRunning((r) => !r);
                }}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                {pomodoroRunning ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Jeda
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    {remainingSec === 0 ? 'Ulangi Sesi' : 'Mulai Timer'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={resetPomodoro}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reset
              </button>
            </div>
          </SpotlightCard>

          <SpotlightCard className="flex flex-col justify-between gap-5 p-6 lg:col-span-5">
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="pomodoro-custom-min"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Durasi Custom ({PHASE_LABELS[phase]}, menit)
                </label>
                <input
                  id="pomodoro-custom-min"
                  type="number"
                  min={1}
                  max={120}
                  disabled={pomodoroRunning}
                  value={durationsMin[phase]}
                  onChange={(e) => updateCustomDuration(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)] disabled:opacity-55"
                />
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-pressed={soundEnabled}
                className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <span className="inline-flex items-center gap-2">
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  )}
                  Bunyi Alarm Web Audio
                </span>
                <span className="text-xs font-bold text-[var(--text-secondary)]">
                  {soundEnabled ? 'Aktif' : 'Mati'}
                </span>
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5 text-center space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Sesi Fokus Selesai Hari Ini
              </p>
              <p className="text-4xl font-extrabold font-mono-tabular text-[var(--text-primary)]">
                {stats.completedFocus}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Tersimpan otomatis di browser perangkat ini.
              </p>
            </div>
          </SpotlightCard>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="flex flex-col items-center justify-center gap-6 p-6 lg:col-span-7">
            <p
              className="text-5xl font-extrabold tracking-tight font-mono-tabular text-[var(--text-primary)] sm:text-6xl"
              aria-live="off"
            >
              {formatStopwatch(swElapsedMs)}
            </p>

            <div className="flex w-full max-w-md flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={toggleStopwatch}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                {swRunning ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Jeda
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Mulai
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={swElapsedMs <= 0}
                onClick={recordLap}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                Catat Lap
              </button>

              <button
                type="button"
                disabled={swElapsedMs <= 0 && laps.length === 0}
                onClick={resetStopwatch}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reset
              </button>
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-5 sm:p-6 lg:col-span-5">
            <h3 className="mb-3 text-sm font-bold text-[var(--text-primary)]">
              Catatan Putaran ({laps.length})
            </h3>
            {laps.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 text-sm text-[var(--text-secondary)]">
                Belum ada putaran tercatat. Klik "Catat Lap" saat stopwatch berjalan.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {laps.map((entry) => (
                  <div
                    key={entry.lapNumber}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  >
                    <span className="font-bold text-[var(--text-primary)]">
                      Lap #{entry.lapNumber}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      +{formatStopwatch(entry.lapMs)}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatStopwatch(entry.totalMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SpotlightCard>
        </div>
      )}
    </div>
  );
}
