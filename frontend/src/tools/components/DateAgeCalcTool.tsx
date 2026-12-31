import { useMemo, useState } from 'react';
import { ArrowLeftRight, Calendar, Check, Copy } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

type CalcMode = 'age' | 'diff' | 'offset';
type OffsetDirection = 'add' | 'sub';

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

interface ParsedDate {
  y: number;
  m: number;
  d: number;
}

function parseIsoDate(iso: string): ParsedDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const y = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const d = Number.parseInt(match[3], 10);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return null;
  }
  return { y, m, d };
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function toUtcMs(date: ParsedDate): number {
  return Date.UTC(date.y, date.m - 1, date.d);
}

function daysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function formatDateLongId(date: ParsedDate): string {
  const utc = new Date(toUtcMs(date));
  const dayName = DAYS_ID[utc.getUTCDay()];
  const monthName = MONTHS_ID[date.m - 1];
  return `${dayName}, ${date.d} ${monthName} ${date.y}`;
}

function exactYmdDiff(start: ParsedDate, end: ParsedDate): { years: number; months: number; days: number } {
  let a = start;
  let b = end;
  if (toUtcMs(a) > toUtcMs(b)) {
    a = end;
    b = start;
  }

  let years = b.y - a.y;
  let months = b.m - a.m;
  let days = b.d - a.d;

  if (days < 0) {
    months -= 1;
    const prevMonth = b.m === 1 ? 12 : b.m - 1;
    const prevYear = b.m === 1 ? b.y - 1 : b.y;
    days += daysInUtcMonth(prevYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

function countWeekdaysInclusiveEndExclusive(start: ParsedDate, end: ParsedDate): number {
  const msA = toUtcMs(start);
  const msB = toUtcMs(end);
  const minMs = Math.min(msA, msB);
  const maxMs = Math.max(msA, msB);
  const totalDays = Math.round((maxMs - minMs) / 86_400_000);
  if (totalDays <= 0) return 0;

  const fullWeeks = Math.floor(totalDays / 7);
  let weekdays = fullWeeks * 5;
  const remainder = totalDays % 7;
  const startDow = new Date(minMs).getUTCDay();
  for (let i = 0; i < remainder; i += 1) {
    const dow = (startDow + i) % 7;
    if (dow !== 0 && dow !== 6) {
      weekdays += 1;
    }
  }
  return weekdays;
}

export default function DateAgeCalcTool() {
  const [mode, setMode] = useState<CalcMode>('age');

  // Mode 1: Hitung Umur
  const [birthIso, setBirthIso] = useState('2000-05-15');
  const [refIso, setRefIso] = useState(todayIso);

  // Mode 2: Selisih 2 Tanggal
  const [startIso, setStartIso] = useState('2026-01-01');
  const [endIso, setEndIso] = useState(todayIso);

  // Mode 3: Tambah / Kurangi Hari
  const [baseIso, setBaseIso] = useState(todayIso);
  const [offsetDir, setOffsetDir] = useState<OffsetDirection>('add');
  const [offsetDaysInput, setOffsetDaysInput] = useState('30');
  const [copiedResult, setCopiedResult] = useState(false);

  const ageResult = useMemo(() => {
    const birth = parseIsoDate(birthIso);
    const ref = parseIsoDate(refIso);
    if (!birth || !ref) return { error: 'Masukkan tanggal lahir dan tanggal acuan yang valid.' };

    const birthMs = toUtcMs(birth);
    const refMs = toUtcMs(ref);
    if (birthMs > refMs) {
      return { error: 'Tanggal lahir tidak boleh lebih besar dari tanggal acuan.' };
    }

    const ymd = exactYmdDiff(birth, ref);
    const totalDays = Math.round((refMs - birthMs) / 86_400_000);
    const birthDayName = DAYS_ID[new Date(birthMs).getUTCDay()];

    // Next birthday countdown relative to ref date
    let nextYear = ref.y;
    const clampedDayThisYear = Math.min(birth.d, daysInUtcMonth(nextYear, birth.m));
    let nextBdayMs = Date.UTC(nextYear, birth.m - 1, clampedDayThisYear);
    if (nextBdayMs <= refMs) {
      nextYear += 1;
      const clampedDayNextYear = Math.min(birth.d, daysInUtcMonth(nextYear, birth.m));
      nextBdayMs = Date.UTC(nextYear, birth.m - 1, clampedDayNextYear);
    }
    const daysToNextBday = Math.round((nextBdayMs - refMs) / 86_400_000);
    const nextAge = nextYear - birth.y;

    return {
      ymd,
      totalDays,
      birthDayName,
      daysToNextBday,
      nextAge,
      nextBdayDate: formatDateLongId({
        y: nextYear,
        m: birth.m,
        d: Math.min(birth.d, daysInUtcMonth(nextYear, birth.m)),
      }),
    };
  }, [birthIso, refIso]);

  const diffResult = useMemo(() => {
    const a = parseIsoDate(startIso);
    const b = parseIsoDate(endIso);
    if (!a || !b) return { error: 'Pilih kedua tanggal yang valid.' };

    const totalDays = Math.abs(Math.round((toUtcMs(b) - toUtcMs(a)) / 86_400_000));
    const weeks = Math.floor(totalDays / 7);
    const remDays = totalDays % 7;
    const approxMonths = (totalDays / 30.4375).toFixed(1);
    const weekdays = countWeekdaysInclusiveEndExclusive(a, b);
    const ymd = exactYmdDiff(a, b);

    return {
      totalDays,
      weeks,
      remDays,
      approxMonths,
      weekdays,
      ymd,
    };
  }, [endIso, startIso]);

  const offsetResult = useMemo(() => {
    const base = parseIsoDate(baseIso);
    if (!base) return { error: 'Pilih tanggal awal yang valid.' };
    const count = Math.min(36500, Math.max(0, Number.parseInt(offsetDaysInput, 10) || 0));
    const delta = offsetDir === 'add' ? count : -count;
    const targetUtc = new Date(toUtcMs(base) + delta * 86_400_000);
    const parsedTarget: ParsedDate = {
      y: targetUtc.getUTCFullYear(),
      m: targetUtc.getUTCMonth() + 1,
      d: targetUtc.getUTCDate(),
    };
    const isoTarget = `${parsedTarget.y}-${String(parsedTarget.m).padStart(2, '0')}-${String(parsedTarget.d).padStart(2, '0')}`;
    return {
      count,
      formatted: formatDateLongId(parsedTarget),
      isoTarget,
    };
  }, [baseIso, offsetDaysInput, offsetDir]);

  const handleCopyOffset = async () => {
    if ('error' in offsetResult) return;
    const ok = await copyPlainText(`${offsetResult.formatted} (${offsetResult.isoTarget})`);
    if (ok) {
      setCopiedResult(true);
      window.setTimeout(() => setCopiedResult(false), 1800);
    }
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Mode kalkulator tanggal"
        className="flex flex-wrap gap-2.5"
      >
        {(
          [
            { id: 'age', label: 'Hitung Umur' },
            { id: 'diff', label: 'Selisih 2 Tanggal' },
            { id: 'offset', label: 'Tambah / Kurangi Hari' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            onClick={() => setMode(tab.id)}
            className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors ${
              mode === tab.id
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode === 'age' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="space-y-5 p-5 sm:p-6 lg:col-span-5">
            <div>
              <label
                htmlFor="age-birth-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Tanggal Lahir
              </label>
              <input
                id="age-birth-input"
                type="date"
                value={birthIso}
                onChange={(e) => setBirthIso(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="age-ref-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Hitung Pada Tanggal
              </label>
              <input
                id="age-ref-input"
                type="date"
                value={refIso}
                onChange={(e) => setRefIso(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <button
              type="button"
              onClick={() => setRefIso(todayIso())}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Gunakan Hari Ini
            </button>
          </SpotlightCard>

          <SpotlightCard className="p-5 sm:p-6 lg:col-span-7">
            {'error' in ageResult ? (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] p-4 text-sm font-medium text-[var(--status-err-fg)]"
              >
                {ageResult.error}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Umur Tepat Saat Ini
                  </p>
                  <p className="mt-2 text-2xl font-extrabold font-mono-tabular text-[var(--text-primary)] sm:text-3xl">
                    {ageResult.ymd.years} Tahun, {ageResult.ymd.months} Bulan, {ageResult.ymd.days} Hari
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">Hari Lahir</p>
                    <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                      {ageResult.birthDayName}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">Total Hari Hidup</p>
                    <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
                      {ageResult.totalDays.toLocaleString('id-ID')} hari
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">
                      Ulang Tahun ke-{ageResult.nextAge}
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--accent)]">
                      {ageResult.daysToNextBday} hari lagi
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {ageResult.nextBdayDate}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </SpotlightCard>
        </div>
      )}

      {mode === 'diff' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="space-y-4 p-5 sm:p-6 lg:col-span-5">
            <div>
              <label
                htmlFor="diff-start-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Tanggal Pertama
              </label>
              <input
                id="diff-start-input"
                type="date"
                value={startIso}
                onChange={(e) => setStartIso(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="diff-end-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Tanggal Kedua
              </label>
              <input
                id="diff-end-input"
                type="date"
                value={endIso}
                onChange={(e) => setEndIso(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setStartIso(endIso);
                setEndIso(startIso);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              Tukar Tanggal
            </button>
          </SpotlightCard>

          <SpotlightCard className="p-5 sm:p-6 lg:col-span-7">
            {'error' in diffResult ? (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] p-4 text-sm font-medium text-[var(--status-err-fg)]"
              >
                {diffResult.error}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Total Rentang Waktu
                  </p>
                  <p className="mt-2 text-3xl font-extrabold font-mono-tabular text-[var(--text-primary)]">
                    {diffResult.totalDays.toLocaleString('id-ID')} Hari
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Setara {diffResult.ymd.years} tahun, {diffResult.ymd.months} bulan, {diffResult.ymd.days} hari
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">Minggu</p>
                    <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
                      {diffResult.weeks} mg {diffResult.remDays} hr
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">Estimasi Bulan</p>
                    <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
                      {diffResult.approxMonths} bln
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">
                      Hari Kerja (Senin-Jumat)
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--accent)]">
                      {diffResult.weekdays.toLocaleString('id-ID')} hari
                    </p>
                  </div>
                </div>
              </div>
            )}
          </SpotlightCard>
        </div>
      )}

      {mode === 'offset' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="space-y-4 p-5 sm:p-6 lg:col-span-6">
            <div>
              <label
                htmlFor="offset-base-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Tanggal Awal
              </label>
              <input
                id="offset-base-input"
                type="date"
                value={baseIso}
                onChange={(e) => setBaseIso(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOffsetDir('add')}
                className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                  offsetDir === 'add'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Tambah (+ Hari)
              </button>
              <button
                type="button"
                onClick={() => setOffsetDir('sub')}
                className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                  offsetDir === 'sub'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Kurangi (- Hari)
              </button>
            </div>

            <div>
              <label
                htmlFor="offset-days-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Jumlah Hari (N)
              </label>
              <input
                id="offset-days-input"
                type="number"
                min={0}
                max={36500}
                value={offsetDaysInput}
                onChange={(e) => setOffsetDaysInput(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              {[7, 14, 30, 90, 180].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setOffsetDaysInput(String(preset))}
                  className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold font-mono-tabular text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  {offsetDir === 'add' ? `+${preset}` : `-${preset}`} hari
                </button>
              ))}
            </div>
          </SpotlightCard>

          <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-6">
            {'error' in offsetResult ? (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] p-4 text-sm font-medium text-[var(--status-err-fg)]"
              >
                {offsetResult.error}
              </p>
            ) : (
              <>
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Tanggal {offsetDir === 'add' ? 'Jatuh Tempo (H+' : 'Mundur (H-'}
                    {offsetResult.count})
                  </p>
                  <p className="text-2xl font-extrabold text-[var(--text-primary)]">
                    {offsetResult.formatted}
                  </p>
                  <p className="text-sm font-mono-tabular text-[var(--text-secondary)]">
                    Format ISO: {offsetResult.isoTarget}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyOffset}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  {copiedResult ? (
                    <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedResult ? 'Tanggal Tersalin!' : 'Salin Tanggal Hasil'}
                </button>
              </>
            )}
          </SpotlightCard>
        </div>
      )}
    </div>
  );
}
