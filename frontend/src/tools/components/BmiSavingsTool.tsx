import { useMemo, useState } from 'react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatRupiah } from '../utils/browserHelpers';

type ToolTab = 'bmi' | 'savings';
type DepositFreq = 'daily' | 'weekly' | 'monthly';

function getBmiClassification(bmi: number): {
  label: string;
  tone: 'ok' | 'warn' | 'err';
} {
  if (bmi < 18.5) return { label: 'Berat Badan Kurang', tone: 'warn' };
  if (bmi < 25) return { label: 'Normal / Ideal', tone: 'ok' };
  if (bmi < 30) return { label: 'Berat Badan Berlebih', tone: 'warn' };
  return { label: 'Obesitas', tone: 'err' };
}

export default function BmiSavingsTool() {
  const [activeTab, setActiveTab] = useState<ToolTab>('bmi');

  const [weightKg, setWeightKg] = useState('62');
  const [heightCm, setHeightCm] = useState('170');

  const [targetAmount, setTargetAmount] = useState('10000000');
  const [currentAmount, setCurrentAmount] = useState('1500000');
  const [depositAmount, setDepositAmount] = useState('500000');
  const [frequency, setFrequency] = useState<DepositFreq>('monthly');

  const bmiData = useMemo(() => {
    const w = Math.max(0, Number(weightKg) || 0);
    const hCm = Math.max(0, Number(heightCm) || 0);
    const hM = hCm / 100;
    if (w <= 0 || hM <= 0) {
      return null;
    }
    const bmi = w / (hM * hM);
    const minIdeal = 18.5 * hM * hM;
    const maxIdeal = 24.9 * hM * hM;
    return {
      bmi,
      status: getBmiClassification(bmi),
      minIdeal,
      maxIdeal,
    };
  }, [heightCm, weightKg]);

  const savingsData = useMemo(() => {
    const target = Math.max(0, Number(targetAmount) || 0);
    const current = Math.max(0, Number(currentAmount) || 0);
    const deposit = Math.max(0, Number(depositAmount) || 0);
    const remaining = Math.max(0, target - current);
    const progressPct = target > 0 ? Math.min(100, (current / target) * 100) : 0;

    if (remaining === 0) {
      return {
        remaining: 0,
        progressPct: 100,
        periods: 0,
        monthsApprox: 0,
        estimatedDate: 'Target sudah tercapai',
      };
    }

    if (deposit <= 0) {
      return {
        remaining,
        progressPct,
        periods: null,
        monthsApprox: null,
        estimatedDate: 'Isi nominal setoran rutin > 0',
      };
    }

    const periods = Math.ceil(remaining / deposit);
    const daysPerPeriod = frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : 30;
    const totalDays = periods * daysPerPeriod;
    const monthsApprox = totalDays / 30;
    const targetDate = new Date(Date.now() + totalDays * 86400 * 1000);
    const formattedDate = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(targetDate);

    return {
      remaining,
      progressPct,
      periods,
      monthsApprox,
      estimatedDate: formattedDate,
    };
  }, [currentAmount, depositAmount, frequency, targetAmount]);

  const freqUnit =
    frequency === 'daily' ? 'hari' : frequency === 'weekly' ? 'minggu' : 'bulan';

  return (
    <SpotlightCard className="space-y-5 p-4 sm:p-5">
      <div role="tablist" aria-label="Pilih mode kalkulator" className="flex gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bmi'}
          onClick={() => setActiveTab('bmi')}
          className={`min-h-[44px] flex-1 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            activeTab === 'bmi'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Kalkulator BMI
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'savings'}
          onClick={() => setActiveTab('savings')}
          className={`min-h-[44px] flex-1 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            activeTab === 'savings'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Target Tabungan
        </button>
      </div>

      {activeTab === 'bmi' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-3 lg:col-span-6">
            <div>
              <label
                htmlFor="bmi-weight"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Berat Badan (kg)
              </label>
              <input
                id="bmi-weight"
                type="number"
                min={1}
                step="0.5"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="bmi-height"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Tinggi Badan (cm)
              </label>
              <input
                id="bmi-height"
                type="number"
                min={40}
                step="1"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 lg:col-span-6">
            {bmiData ? (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-secondary)]">
                    Skor BMI Anda
                  </span>
                  <span className="font-mono-tabular text-3xl font-bold text-[var(--accent)]">
                    {bmiData.bmi.toFixed(1)}
                  </span>
                </div>

                <div
                  className={`inline-flex rounded-xl px-3 py-1.5 text-xs font-bold ${
                    bmiData.status.tone === 'ok'
                      ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                      : bmiData.status.tone === 'warn'
                        ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]'
                        : 'bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
                  }`}
                >
                  {bmiData.status.label}
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Kisaran berat badan ideal (BMI 18,5 sampai 24,9) untuk tinggi{' '}
                  <strong className="text-[var(--text-primary)]">{heightCm} cm</strong> adalah{' '}
                  <strong className="font-mono-tabular text-[var(--text-primary)]">
                    {bmiData.minIdeal.toFixed(1)} kg
                  </strong>{' '}
                  hingga{' '}
                  <strong className="font-mono-tabular text-[var(--text-primary)]">
                    {bmiData.maxIdeal.toFixed(1)} kg
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                Masukkan berat dan tinggi badan di atas 0 untuk menghitung BMI.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-3 lg:col-span-6">
            <div>
              <label
                htmlFor="sav-target"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Target Tabungan (Rp)
              </label>
              <input
                id="sav-target"
                type="number"
                min={0}
                step={50000}
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sav-current"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Saldo Saat Ini (Rp)
                </label>
                <input
                  id="sav-current"
                  type="number"
                  min={0}
                  step={50000}
                  value={currentAmount}
                  onChange={(e) => setCurrentAmount(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="sav-deposit"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Setoran Rutin (Rp)
                </label>
                <input
                  id="sav-deposit"
                  type="number"
                  min={0}
                  step={10000}
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sav-frequency"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Frekuensi Setoran
              </label>
              <select
                id="sav-frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as DepositFreq)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
              >
                <option value="daily">Setiap Hari</option>
                <option value="weekly">Setiap Minggu</option>
                <option value="monthly">Setiap Bulan</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 lg:col-span-6">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Progres Terkumpul
              </span>
              <span className="font-mono-tabular text-sm font-bold text-[var(--accent)]">
                {savingsData.progressPct.toFixed(1)}%
              </span>
            </div>

            <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                style={{ width: `${savingsData.progressPct}%` }}
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
              />
            </div>

            <div className="space-y-1.5 pt-1 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Kekurangan Dana</span>
                <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
                  {formatRupiah(savingsData.remaining)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Durasi Dibutuhkan</span>
                <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
                  {savingsData.periods === null
                    ? 'Tidak terhitung'
                    : `${savingsData.periods} ${freqUnit}`}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Perkiraan Tercapai</span>
                <span className="font-bold text-[var(--status-ok-fg)]">
                  {savingsData.estimatedDate}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}
