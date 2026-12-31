import { useMemo, useState } from 'react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatRupiah } from '../utils/browserHelpers';

const TENOR_OPTIONS = [1, 3, 6, 12, 18, 24] as const;

export default function DiscountInstallmentTool() {
  const [priceRaw, setPriceRaw] = useState('1500000');
  const [disc1Raw, setDisc1Raw] = useState('20');
  const [disc2Raw, setDisc2Raw] = useState('10');
  const [dpRaw, setDpRaw] = useState('0');
  const [tenorMonths, setTenorMonths] = useState<number>(6);
  const [flatInterestRaw, setFlatInterestRaw] = useState('0');

  const calc = useMemo(() => {
    const price = Math.max(0, Number(priceRaw) || 0);
    const disc1 = Math.min(100, Math.max(0, Number(disc1Raw) || 0));
    const disc2 = Math.min(100, Math.max(0, Number(disc2Raw) || 0));
    const afterFirst = price * (1 - disc1 / 100);
    const finalPrice = afterFirst * (1 - disc2 / 100);
    const savedAmount = Math.max(0, price - finalPrice);

    const dp = Math.min(finalPrice, Math.max(0, Number(dpRaw) || 0));
    const principal = Math.max(0, finalPrice - dp);
    const months = Math.max(1, tenorMonths);
    const monthlyRatePct = Math.max(0, Number(flatInterestRaw) || 0);

    const monthlyInterest = principal * (monthlyRatePct / 100);
    const monthlyInstallment = principal / months + monthlyInterest;
    const totalPaid = dp + monthlyInstallment * months;

    return {
      price,
      finalPrice,
      savedAmount,
      effectivePct: price > 0 ? (savedAmount / price) * 100 : 0,
      dp,
      principal,
      monthlyInstallment,
      totalPaid,
    };
  }, [disc1Raw, disc2Raw, dpRaw, flatInterestRaw, priceRaw, tenorMonths]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div>
          <label
            htmlFor="disc-price-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Harga Awal (Rp)
          </label>
          <input
            id="disc-price-input"
            type="number"
            min={0}
            step={1000}
            value={priceRaw}
            onChange={(e) => setPriceRaw(e.target.value)}
            className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="disc-pct-1"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Diskon Utama (%)
            </label>
            <input
              id="disc-pct-1"
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={disc1Raw}
              onChange={(e) => setDisc1Raw(e.target.value)}
              className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="disc-pct-2"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Diskon Tambahan (%)
            </label>
            <input
              id="disc-pct-2"
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={disc2Raw}
              onChange={(e) => setDisc2Raw(e.target.value)}
              className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="disc-dp-input"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Uang Muka / DP (Rp)
            </label>
            <input
              id="disc-dp-input"
              type="number"
              min={0}
              step={10000}
              value={dpRaw}
              onChange={(e) => setDpRaw(e.target.value)}
              className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="disc-interest-input"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Bunga Flat / Bulan (%)
            </label>
            <input
              id="disc-interest-input"
              type="number"
              min={0}
              max={50}
              step="0.1"
              value={flatInterestRaw}
              onChange={(e) => setFlatInterestRaw(e.target.value)}
              className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div>
          <span className="mb-2 block text-sm font-semibold text-[var(--text-primary)]">
            Tenor Cicilan
          </span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {TENOR_OPTIONS.map((months) => {
              const active = tenorMonths === months;
              return (
                <button
                  key={months}
                  type="button"
                  onClick={() => setTenorMonths(months)}
                  className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {months} bln
                </button>
              );
            })}
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Harga Setelah Diskon
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-[var(--accent)] sm:text-3xl">
            {formatRupiah(calc.finalPrice)}
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--status-ok-fg)]">
            Hemat {formatRupiah(calc.savedAmount)} ({calc.effectivePct.toFixed(1)}%)
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Cicilan ({tenorMonths} bulan)
            </p>
            <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
              {formatRupiah(calc.monthlyInstallment)}/bln
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Pokok Pinjaman (Setelah DP)
            </p>
            <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
              {formatRupiah(calc.principal)}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-[var(--text-secondary)]">Total Pembayaran (DP + Cicilan)</span>
            <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
              {formatRupiah(calc.totalPaid)}
            </span>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
