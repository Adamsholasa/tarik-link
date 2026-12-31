import { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';

type UnitGroupId = 'data' | 'speed' | 'length' | 'weight' | 'temp';

interface UnitOption {
  id: string;
  label: string;
  toBaseFactor?: number;
}

interface UnitGroup {
  id: UnitGroupId;
  label: string;
  defaultFrom: string;
  defaultTo: string;
  defaultValue: string;
  units: ReadonlyArray<UnitOption>;
}

const UNIT_GROUPS: ReadonlyArray<UnitGroup> = [
  {
    id: 'data',
    label: 'Data Digital',
    defaultFrom: 'GB',
    defaultTo: 'MB',
    defaultValue: '2',
    units: [
      { id: 'B', label: 'Byte (B)', toBaseFactor: 1 },
      { id: 'KB', label: 'Kilobyte (KB)', toBaseFactor: 1024 },
      { id: 'MB', label: 'Megabyte (MB)', toBaseFactor: 1024 ** 2 },
      { id: 'GB', label: 'Gigabyte (GB)', toBaseFactor: 1024 ** 3 },
      { id: 'TB', label: 'Terabyte (TB)', toBaseFactor: 1024 ** 4 },
    ],
  },
  {
    id: 'speed',
    label: 'Kecepatan Internet',
    defaultFrom: 'Mbps',
    defaultTo: 'MB/s',
    defaultValue: '100',
    units: [
      { id: 'Mbps', label: 'Megabit/detik (Mbps)', toBaseFactor: 1_000_000 },
      { id: 'MB/s', label: 'Megabyte/detik (MB/s)', toBaseFactor: 8_000_000 },
      { id: 'Gbps', label: 'Gigabit/detik (Gbps)', toBaseFactor: 1_000_000_000 },
      { id: 'KB/s', label: 'Kilobyte/detik (KB/s)', toBaseFactor: 8_000 },
    ],
  },
  {
    id: 'length',
    label: 'Panjang',
    defaultFrom: 'km',
    defaultTo: 'm',
    defaultValue: '1.5',
    units: [
      { id: 'mm', label: 'Milimeter (mm)', toBaseFactor: 0.001 },
      { id: 'cm', label: 'Sentimeter (cm)', toBaseFactor: 0.01 },
      { id: 'm', label: 'Meter (m)', toBaseFactor: 1 },
      { id: 'km', label: 'Kilometer (km)', toBaseFactor: 1000 },
      { id: 'inci', label: 'Inci (in)', toBaseFactor: 0.0254 },
      { id: 'kaki', label: 'Kaki (ft)', toBaseFactor: 0.3048 },
    ],
  },
  {
    id: 'weight',
    label: 'Berat',
    defaultFrom: 'kg',
    defaultTo: 'g',
    defaultValue: '2.5',
    units: [
      { id: 'mg', label: 'Miligram (mg)', toBaseFactor: 0.001 },
      { id: 'g', label: 'Gram (g)', toBaseFactor: 1 },
      { id: 'kg', label: 'Kilogram (kg)', toBaseFactor: 1000 },
      { id: 'ons', label: 'Ons (100g)', toBaseFactor: 100 },
      { id: 'pon', label: 'Pon (lb)', toBaseFactor: 453.59237 },
    ],
  },
  {
    id: 'temp',
    label: 'Suhu',
    defaultFrom: 'C',
    defaultTo: 'F',
    defaultValue: '28',
    units: [
      { id: 'C', label: 'Celcius (°C)' },
      { id: 'F', label: 'Fahrenheit (°F)' },
      { id: 'K', label: 'Kelvin (K)' },
    ],
  },
];

function convertTemperature(value: number, fromId: string, toId: string): number {
  let celsius = value;
  if (fromId === 'F') {
    celsius = ((value - 32) * 5) / 9;
  } else if (fromId === 'K') {
    celsius = value - 273.15;
  }

  if (toId === 'F') {
    return (celsius * 9) / 5 + 32;
  }
  if (toId === 'K') {
    return celsius + 273.15;
  }
  return celsius;
}

function formatConvertedNumber(val: number): string {
  if (!Number.isFinite(val)) {
    return '0';
  }
  if (Math.abs(val) >= 1000 || val === 0 || Math.abs(val) >= 0.001) {
    return Number(val.toFixed(6)).toString();
  }
  return val.toExponential(4);
}

export default function UnitConverterTool() {
  const [groupId, setGroupId] = useState<UnitGroupId>('speed');
  const [rawValue, setRawValue] = useState('100');
  const [fromUnit, setFromUnit] = useState('Mbps');
  const [toUnit, setToUnit] = useState('MB/s');

  const activeGroup = UNIT_GROUPS.find((g) => g.id === groupId) ?? UNIT_GROUPS[0];

  const handleSelectGroup = (nextId: UnitGroupId) => {
    const nextGroup = UNIT_GROUPS.find((g) => g.id === nextId) ?? UNIT_GROUPS[0];
    setGroupId(nextId);
    setFromUnit(nextGroup.defaultFrom);
    setToUnit(nextGroup.defaultTo);
    setRawValue(nextGroup.defaultValue);
  };

  const handleSwap = () => {
    setFromUnit(toUnit);
    setToUnit(fromUnit);
  };

  const result = useMemo(() => {
    const num = Number(rawValue);
    if (!rawValue.trim() || Number.isNaN(num)) {
      return null;
    }

    if (activeGroup.id === 'temp') {
      return convertTemperature(num, fromUnit, toUnit);
    }

    const fromObj = activeGroup.units.find((u) => u.id === fromUnit);
    const toObj = activeGroup.units.find((u) => u.id === toUnit);
    if (!fromObj?.toBaseFactor || !toObj?.toBaseFactor) {
      return null;
    }
    return (num * fromObj.toBaseFactor) / toObj.toBaseFactor;
  }, [activeGroup, fromUnit, rawValue, toUnit]);

  return (
    <SpotlightCard className="space-y-5 p-4 sm:p-5">
      <div role="tablist" aria-label="Pilih grup satuan" className="flex gap-2 overflow-x-auto pb-1">
        {UNIT_GROUPS.map((group) => {
          const active = group.id === groupId;
          return (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectGroup(group.id)}
              className={`min-h-[44px] shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {group.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
        <div className="sm:col-span-4">
          <label
            htmlFor="unit-value-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Nilai Masukan
          </label>
          <input
            id="unit-value-input"
            type="number"
            step="any"
            value={rawValue}
            onChange={(e) => setRawValue(e.target.value)}
            className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-base text-[var(--text-primary)]"
          />
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="unit-from-select"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Dari Satuan
          </label>
          <select
            id="unit-from-select"
            value={fromUnit}
            onChange={(e) => setFromUnit(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
          >
            {activeGroup.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-center sm:col-span-2">
          <button
            type="button"
            onClick={handleSwap}
            aria-label="Tukar satuan asal dan tujuan"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span>Tukar</span>
          </button>
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="unit-to-select"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Ke Satuan
          </label>
          <select
            id="unit-to-select"
            value={toUnit}
            onChange={(e) => setToUnit(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
          >
            {activeGroup.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Hasil Konversi
        </p>
        <p
          aria-live="polite"
          className="font-mono-tabular mt-1 break-all text-2xl font-bold text-[var(--accent)] sm:text-3xl"
        >
          {result === null ? 'Masukkan angka valid' : `${formatConvertedNumber(result)} ${toUnit}`}
        </p>
        {result !== null && (
          <p className="font-mono-tabular mt-1.5 text-xs text-[var(--text-secondary)]">
            {rawValue} {fromUnit} = {formatConvertedNumber(result)} {toUnit}
          </p>
        )}
      </div>
    </SpotlightCard>
  );
}
