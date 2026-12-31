import { useMemo, useState } from 'react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatRupiah } from '../utils/browserHelpers';

type ZakatType = 'income' | 'maal';

export default function ZakatCalculatorTool() {
  const [zakatType, setZakatType] = useState<ZakatType>('income');
  const [goldPricePerGram, setGoldPricePerGram] = useState('1500000');

  // Zakat penghasilan inputs
  const [monthlySalary, setMonthlySalary] = useState('8500000');
  const [otherIncome, setOtherIncome] = useState('0');
  const [monthlyDebt, setMonthlyDebt] = useState('0');

  // Zakat maal inputs
  const [savingsAsset, setSavingsAsset] = useState('150000000');
  const [goldAsset, setGoldAsset] = useState('0');
  const [dueDebt, setDueDebt] = useState('0');
  const [haulReached, setHaulReached] = useState(true);

  const calc = useMemo(() => {
    const goldPrice = Math.max(0, Number(goldPricePerGram) || 0);
    const annualNisab = 85 * goldPrice;
    const monthlyNisab = annualNisab / 12;

    if (zakatType === 'income') {
      const gross = Math.max(0, Number(monthlySalary) || 0) + Math.max(0, Number(otherIncome) || 0);
      const deduction = Math.max(0, Number(monthlyDebt) || 0);
      const netMonthly = Math.max(0, gross - deduction);
      const wajib = netMonthly > 0 && netMonthly >= monthlyNisab;
      const zakatMonthly = wajib ? netMonthly * 0.025 : 0;

      return {
        netBase: netMonthly,
        nisabTarget: monthlyNisab,
        wajib,
        zakatPrimary: zakatMonthly,
        zakatSecondary: zakatMonthly * 12,
        note: wajib
          ? 'Penghasilan bersih bulanan telah memenuhi nisab (setara 85 gram emas per tahun).'
          : 'Penghasilan bersih bulanan belum mencapai batas nisab sehingga belum wajib zakat penghasilan.',
      };
    }

    const totalAsset = Math.max(0, Number(savingsAsset) || 0) + Math.max(0, Number(goldAsset) || 0);
    const debt = Math.max(0, Number(dueDebt) || 0);
    const netWealth = Math.max(0, totalAsset - debt);
    const meetsNisab = netWealth > 0 && netWealth >= annualNisab;
    const wajib = meetsNisab && haulReached;
    const zakatMaal = wajib ? netWealth * 0.025 : 0;

    return {
      netBase: netWealth,
      nisabTarget: annualNisab,
      wajib,
      zakatPrimary: zakatMaal,
      zakatSecondary: null,
      note: !meetsNisab
        ? 'Total harta bersih belum mencapai nisab 85 gram emas.'
        : !haulReached
          ? 'Harta sudah mencapai nisab, namun menunggu genap 1 tahun kepemilikan (haul).'
          : 'Harta telah memenuhi nisab 85 gram emas dan haul 1 tahun.',
    };
  }, [
    dueDebt,
    goldAsset,
    goldPricePerGram,
    haulReached,
    monthlyDebt,
    monthlySalary,
    otherIncome,
    savingsAsset,
    zakatType,
  ]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-7">
        <div role="tablist" aria-label="Jenis Zakat" className="flex gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={zakatType === 'income'}
            onClick={() => setZakatType('income')}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
              zakatType === 'income'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Zakat Penghasilan
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={zakatType === 'maal'}
            onClick={() => setZakatType('maal')}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
              zakatType === 'maal'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Zakat Maal (Harta)
          </button>
        </div>

        <div>
          <label
            htmlFor="zakat-gold-price"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Acuan Harga Emas / Gram (Rp)
          </label>
          <input
            id="zakat-gold-price"
            type="number"
            min={0}
            step={10000}
            value={goldPricePerGram}
            onChange={(e) => setGoldPricePerGram(e.target.value)}
            className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
          />
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Nilai bawaan adalah estimasi referensi dan dapat Anda ubah sesuai harga emas terbaru (nisab = 85 gram emas).
          </p>
        </div>

        {zakatType === 'income' ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="zakat-salary"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Penghasilan / Gaji per Bulan (Rp)
              </label>
              <input
                id="zakat-salary"
                type="number"
                min={0}
                step={50000}
                value={monthlySalary}
                onChange={(e) => setMonthlySalary(e.target.value)}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="zakat-other-income"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Bonus / Pendapatan Lain (Rp)
                </label>
                <input
                  id="zakat-other-income"
                  type="number"
                  min={0}
                  step={50000}
                  value={otherIncome}
                  onChange={(e) => setOtherIncome(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="zakat-monthly-debt"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Cicilan Pokok / Hutang Jatuh Tempo (Rp)
                </label>
                <input
                  id="zakat-monthly-debt"
                  type="number"
                  min={0}
                  step={50000}
                  value={monthlyDebt}
                  onChange={(e) => setMonthlyDebt(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="zakat-savings-asset"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Nilai Tabungan, Giro, atau Deposito (Rp)
              </label>
              <input
                id="zakat-savings-asset"
                type="number"
                min={0}
                step={100000}
                value={savingsAsset}
                onChange={(e) => setSavingsAsset(e.target.value)}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="zakat-gold-asset"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Nilai Emas / Aset Lainnya (Rp)
                </label>
                <input
                  id="zakat-gold-asset"
                  type="number"
                  min={0}
                  step={100000}
                  value={goldAsset}
                  onChange={(e) => setGoldAsset(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="zakat-due-debt"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Hutang Jatuh Tempo (Rp)
                </label>
                <input
                  id="zakat-due-debt"
                  type="number"
                  min={0}
                  step={100000}
                  value={dueDebt}
                  onChange={(e) => setDueDebt(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5">
              <div>
                <span
                  id="zakat-haul-label"
                  className="block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Sudah genap 1 tahun (Haul)
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  Zakat Maal diwajibkan setelah aset tersimpan 1 tahun hijriah.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={haulReached}
                aria-labelledby="zakat-haul-label"
                onClick={() => setHaulReached((v) => !v)}
                className={`min-h-[44px] min-w-[68px] shrink-0 rounded-xl border px-3 text-xs font-bold ${
                  haulReached
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                }`}
              >
                {haulReached ? 'Sudah' : 'Belum'}
              </button>
            </div>
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-5">
        <div
          className={`inline-flex rounded-xl px-3 py-1.5 text-xs font-bold ${
            calc.wajib
              ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
              : 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]'
          }`}
        >
          {calc.wajib ? 'Wajib Zakat (2,5%)' : 'Belum Wajib Zakat'}
        </div>

        <div>
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {zakatType === 'income' ? 'Nominal Zakat per Bulan' : 'Nominal Zakat Maal'}
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-[var(--accent)] sm:text-3xl">
            {formatRupiah(calc.zakatPrimary)}
          </p>
          {calc.zakatSecondary !== null && calc.wajib && (
            <p className="font-mono-tabular mt-1 text-xs font-semibold text-[var(--text-secondary)]">
              Setara {formatRupiah(calc.zakatSecondary)} per tahun
            </p>
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-secondary)]">
              {zakatType === 'income' ? 'Pendapatan Bersih' : 'Harta Bersih'}
            </span>
            <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
              {formatRupiah(calc.netBase)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-secondary)]">
              {zakatType === 'income' ? 'Nisab Bulanan' : 'Nisab (85g Emas)'}
            </span>
            <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
              {formatRupiah(calc.nisabTarget)}
            </span>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{calc.note}</p>
      </SpotlightCard>
    </div>
  );
}
