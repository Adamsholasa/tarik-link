import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Clock, MapPin, RefreshCw, Search, WifiOff } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';

const CITY_STORAGE_KEY = 'sholix_prayer_city_v1';
const CACHE_STORAGE_KEY = 'sholix_prayer_cache_v1';

const POPULAR_CITIES = [
  'Jakarta',
  'Binjai',
  'Medan',
  'Bandung',
  'Surabaya',
  'Yogyakarta',
  'Semarang',
  'Makassar',
  'Palembang',
  'Denpasar',
  'Balikpapan',
  'Banda Aceh',
] as const;

interface PrayerTimings {
  Imsak: string;
  Fajr: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
}

interface PrayerCachePayload {
  dateKey: string;
  city: string;
  readableDate: string;
  hijriDate: string;
  timings: PrayerTimings;
}

const PRAYER_LIST: ReadonlyArray<{ key: keyof PrayerTimings; label: string }> = [
  { key: 'Imsak', label: 'Imsak' },
  { key: 'Fajr', label: 'Subuh' },
  { key: 'Dhuhr', label: 'Dzuhur' },
  { key: 'Asr', label: 'Ashar' },
  { key: 'Maghrib', label: 'Maghrib' },
  { key: 'Isha', label: 'Isya' },
];

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cleanTime(raw: string): string {
  const match = raw.match(/\d{2}:\d{2}/);
  return match ? match[0] : raw;
}

function loadSavedCity(): string {
  try {
    return window.localStorage.getItem(CITY_STORAGE_KEY) || 'Jakarta';
  } catch {
    return 'Jakarta';
  }
}

function loadCachedSchedule(city: string): PrayerCachePayload | null {
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PrayerCachePayload;
    if (
      parsed &&
      parsed.dateKey === getTodayKey() &&
      parsed.city.toLowerCase() === city.toLowerCase() &&
      parsed.timings?.Fajr
    ) {
      return parsed;
    }
  } catch {
    // Ignore invalid storage cache.
  }
  return null;
}

function saveScheduleCache(payload: PrayerCachePayload): void {
  try {
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(payload));
    window.localStorage.setItem(CITY_STORAGE_KEY, payload.city);
  } catch {
    // Ignore storage quota issues safely.
  }
}

export default function PrayerTimesTool() {
  const [city, setCity] = useState<string>(() => loadSavedCity());
  const [cityInput, setCityInput] = useState<string>(() => loadSavedCity());
  const [schedule, setSchedule] = useState<PrayerCachePayload | null>(() =>
    loadCachedSchedule(loadSavedCity()),
  );
  const [loading, setLoading] = useState(false);
  const [offlineNote, setOfflineNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchPrayerSchedule = useCallback(async (targetCity: string, forceNetwork = false) => {
    const cleanCity = targetCity.trim() || 'Jakarta';
    setCity(cleanCity);
    setCityInput(cleanCity);
    setErrorMsg(null);
    setOfflineNote(null);

    try {
      window.localStorage.setItem(CITY_STORAGE_KEY, cleanCity);
    } catch {
      // Ignore storage failures.
    }

    const cached = !forceNetwork ? loadCachedSchedule(cleanCity) : null;
    if (cached) {
      setSchedule(cached);
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (cached) {
        setOfflineNote('Anda sedang offline. Menampilkan jadwal tersimpan untuk hari ini.');
      } else {
        setErrorMsg('Anda sedang offline dan jadwal untuk kota ini belum tersimpan.');
      }
      return;
    }

    setLoading(true);
    try {
      const endpoint = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(
        cleanCity,
      )}&country=Indonesia&method=20`;
      const res = await fetch(endpoint);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        code?: number;
        data?: {
          timings?: Record<string, string>;
          date?: {
            readable?: string;
            hijri?: {
              day?: string;
              month?: { en?: string };
              year?: string;
            };
          };
        };
      };

      const t = json.data?.timings;
      if (!t || !t.Fajr) {
        throw new Error('Data jadwal tidak ditemukan untuk kota tersebut.');
      }

      const h = json.data?.date?.hijri;
      const hijriText = h?.day && h?.month?.en && h?.year ? `${h.day} ${h.month.en} ${h.year} H` : '';

      const nextPayload: PrayerCachePayload = {
        dateKey: getTodayKey(),
        city: cleanCity,
        readableDate: json.data?.date?.readable || getTodayKey(),
        hijriDate: hijriText,
        timings: {
          Imsak: cleanTime(t.Imsak || t.Fajr),
          Fajr: cleanTime(t.Fajr),
          Dhuhr: cleanTime(t.Dhuhr),
          Asr: cleanTime(t.Asr),
          Maghrib: cleanTime(t.Maghrib),
          Isha: cleanTime(t.Isha),
        },
      };
      setSchedule(nextPayload);
      saveScheduleCache(nextPayload);
    } catch {
      const fallback = loadCachedSchedule(cleanCity);
      if (fallback) {
        setSchedule(fallback);
        setOfflineNote('Koneksi bermasalah. Menampilkan jadwal terakhir yang tersimpan hari ini.');
      } else {
        setErrorMsg(
          `Gagal memuat jadwal sholat untuk "${cleanCity}". Pastikan ejaan kota benar atau cek koneksi internet Anda.`,
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPrayerSchedule(city);
    // Initial load once on mount for persisted city.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nextPrayer = useMemo(() => {
    if (!schedule) return null;
    const now = new Date(nowTick);

    for (const item of PRAYER_LIST.filter((p) => p.key !== 'Imsak')) {
      const [hh, mm] = schedule.timings[item.key].split(':').map(Number);
      if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      const diffSec = Math.floor((target.getTime() - now.getTime()) / 1000);
      if (diffSec >= 0) {
        const hrs = String(Math.floor(diffSec / 3600)).padStart(2, '0');
        const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
        const secs = String(diffSec % 60).padStart(2, '0');
        return {
          key: item.key,
          label: item.label,
          timeStr: schedule.timings[item.key],
          countdown: `${hrs}:${mins}:${secs}`,
          tomorrow: false,
        };
      }
    }

    // After Isha -> countdown to tomorrow's Subuh
    const [sh, sm] = schedule.timings.Fajr.split(':').map(Number);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(Number.isNaN(sh) ? 4 : sh, Number.isNaN(sm) ? 30 : sm, 0, 0);
    const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
    const hrs = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const secs = String(diffSec % 60).padStart(2, '0');

    return {
      key: 'Fajr' as keyof PrayerTimings,
      label: 'Subuh (Besok)',
      timeStr: schedule.timings.Fajr,
      countdown: `${hrs}:${mins}:${secs}`,
      tomorrow: true,
    };
  }, [nowTick, schedule]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    void fetchPrayerSchedule(cityInput, true);
  };

  return (
    <div className="space-y-5">
      <SpotlightCard className="space-y-4 p-5 sm:p-6">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label
              htmlFor="prayer-city-select"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Pilih Kota Populer
            </label>
            <select
              id="prayer-city-select"
              value={POPULAR_CITIES.includes(city as (typeof POPULAR_CITIES)[number]) ? city : ''}
              onChange={(e) => {
                if (e.target.value) {
                  void fetchPrayerSchedule(e.target.value);
                }
              }}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value="">Kota Kustom ({city})</option>
              {POPULAR_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-5">
            <label
              htmlFor="prayer-city-input"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Atau Cari Nama Kota Indonesia
            </label>
            <input
              id="prayer-city-input"
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="Contoh: Binjai, Bogor, Malang..."
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-55"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Cari</span>
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{schedule?.city || city}, Indonesia · Metode Kemenag RI</span>
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchPrayerSchedule(city, true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Segarkan Jadwal</span>
          </button>
        </div>

        {offlineNote && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] p-3 text-xs font-semibold text-[var(--status-warn-fg)]"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{offlineNote}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-sm font-semibold text-[var(--status-err-fg)]"
          >
            {errorMsg}
          </div>
        )}
      </SpotlightCard>

      {schedule && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Waktu Sholat Berikutnya
              </p>
              <p className="text-2xl font-bold text-[var(--text-primary)]">
                {nextPrayer?.label} · <span className="font-mono-tabular">{nextPrayer?.timeStr}</span>
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {schedule.readableDate}
                {schedule.hijriDate ? ` · ${schedule.hijriDate}` : ''}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--accent)] bg-[var(--bg-ground)] p-4 text-center">
              <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                <Clock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Menuju Adzan</span>
              </p>
              <p
                aria-live="polite"
                className="font-mono-tabular text-4xl font-bold tracking-tight text-[var(--text-primary)]"
              >
                {nextPrayer?.countdown}
              </p>
            </div>
          </SpotlightCard>

          <SpotlightCard className="flex flex-col justify-center p-5 sm:p-6 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {PRAYER_LIST.map((item) => {
                const isNext = nextPrayer && !nextPrayer.tomorrow && nextPrayer.key === item.key;
                return (
                  <div
                    key={item.key}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isNext
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        isNext ? 'opacity-90' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold">
                      {schedule.timings[item.key]}
                    </p>
                  </div>
                );
              })}
            </div>
          </SpotlightCard>
        </div>
      )}
    </div>
  );
}
