import { useMemo, useState } from 'react';

import { SpotlightCard } from '../../components/MotionPrimitives';

const HIJRI_MONTHS = [
  'Muharram',
  'Safar',
  'Rabiul Awal',
  'Rabiul Akhir',
  'Jumadil Awal',
  'Jumadil Akhir',
  'Rajab',
  'Syaban',
  'Ramadhan',
  'Syawal',
  'Dzulqadah',
  'Dzulhijjah',
] as const;

function resolveIslamicCalendarLocale(): string {
  try {
    const supported = Intl.supportedValuesOf?.('calendar') ?? [];
    if (supported.includes('islamic-umalqura')) {
      return 'id-ID-u-ca-islamic-umalqura';
    }
  } catch {
    // Fallback handled below.
  }
  return 'id-ID-u-ca-islamic-umalqura';
}

function formatHijriDateParts(date: Date, timeZone: 'UTC' | undefined): {
  full: string;
  weekday: string;
  monthIndex: number | null;
} {
  const locale = resolveIslamicCalendarLocale();
  try {
    const formatter = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long',
      timeZone,
    });
    const parts = formatter.formatToParts(date);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';

    const numericFormatter = new Intl.DateTimeFormat(locale, {
      month: 'numeric',
      timeZone,
    });
    const numMonthStr = numericFormatter
      .formatToParts(date)
      .find((p) => p.type === 'month')?.value;
    const monthNum = numMonthStr ? parseInt(numMonthStr, 10) : NaN;

    return {
      full: formatter.format(date),
      weekday,
      monthIndex: Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12 ? monthNum : null,
    };
  } catch {
    const fallback = new Intl.DateTimeFormat('id-ID-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long',
      timeZone,
    });
    return {
      full: fallback.format(date),
      weekday: '',
      monthIndex: null,
    };
  }
}

function getTodayIsoInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function HijriCalendarTool() {
  const [selectedIso, setSelectedIso] = useState<string>(() => getTodayIsoInput());

  const todayInfo = useMemo(() => {
    const now = new Date();
    const gregorian = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(now);
    const hijri = formatHijriDateParts(now, undefined);
    return { gregorian, hijri };
  }, []);

  const convertedInfo = useMemo(() => {
    const match = selectedIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcMidday = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const gregorian = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(utcMidday);
    const hijri = formatHijriDateParts(utcMidday, 'UTC');
    return { gregorian, hijri };
  }, [selectedIso]);

  const activeHijriMonth = convertedInfo?.hijri.monthIndex ?? todayInfo.hijri.monthIndex;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Hari Ini (Kalender Hijriah)
          </p>
          <p className="mt-1 text-xl font-bold text-[var(--accent)] sm:text-2xl">
            {todayInfo.hijri.full}
          </p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Masehi: {todayInfo.gregorian}
          </p>
        </div>

        <hr className="border-[var(--border-soft)]" />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="hijri-date-picker"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Konversi Tanggal Masehi ke Hijriah
            </label>
            <button
              type="button"
              onClick={() => setSelectedIso(getTodayIsoInput())}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Hari Ini
            </button>
          </div>

          <input
            id="hijri-date-picker"
            type="date"
            value={selectedIso}
            onChange={(e) => setSelectedIso(e.target.value)}
            className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
          />

          {convertedInfo && (
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Hasil Konversi
              </p>
              <p className="mt-1 text-base font-bold text-[var(--text-primary)]">
                {convertedInfo.hijri.full}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {convertedInfo.gregorian}
              </p>
            </div>
          )}
        </div>
      </SpotlightCard>

      <SpotlightCard className="space-y-3 p-4 sm:p-5 lg:col-span-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Urutan 12 Bulan Hijriah
          </h3>
          {activeHijriMonth && (
            <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--accent)]">
              Bulan ke-{activeHijriMonth}
            </span>
          )}
        </div>

        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {HIJRI_MONTHS.map((name, idx) => {
            const monthNum = idx + 1;
            const isCurrent = activeHijriMonth === monthNum;
            return (
              <li
                key={name}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  isCurrent
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
                }`}
              >
                <span className="font-mono-tabular mr-1.5 opacity-80">{monthNum}.</span>
                <span>{name}</span>
              </li>
            );
          })}
        </ol>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Menggunakan standar perhitungan astronomis Umm al-Qura (`Intl` browser). Penetapan resmi awal Ramadhan, Syawal, dan Dzulhijjah di Indonesia dapat berbeda plus atau minus 1 hari sesuai hasil rukyatul hilal setempat.
        </p>
      </SpotlightCard>
    </div>
  );
}
