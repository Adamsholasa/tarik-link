import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, formatRupiah } from '../utils/browserHelpers';

type TabMode = 'terbilang' | 'radix';
type CaseStyle = 'sentence' | 'upper';

const UNITS_ID = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
];

function chunkToWords(num: number): string {
  if (num === 0) return '';
  if (num < 12) return UNITS_ID[num];
  if (num < 20) return `${UNITS_ID[num - 10]} belas`;
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const rem = num % 10;
    return `${UNITS_ID[tens]} puluh${rem ? ` ${UNITS_ID[rem]}` : ''}`;
  }
  if (num < 200) {
    const rem = num % 100;
    return `seratus${rem ? ` ${chunkToWords(rem)}` : ''}`;
  }
  const hundreds = Math.floor(num / 100);
  const rem = num % 100;
  return `${UNITS_ID[hundreds]} ratus${rem ? ` ${chunkToWords(rem)}` : ''}`;
}

export function numberToTerbilang(n: number): string {
  const safe = Math.floor(Math.abs(n));
  if (!Number.isFinite(safe) || safe === 0) return 'nol';

  const scales = ['', 'ribu', 'juta', 'miliar', 'triliun'];
  let remaining = safe;
  let scaleIdx = 0;
  const parts: string[] = [];

  while (remaining > 0 && scaleIdx < scales.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      if (scaleIdx === 1 && chunk === 1) {
        parts.unshift('seribu');
      } else {
        const words = chunkToWords(chunk);
        parts.unshift(scales[scaleIdx] ? `${words} ${scales[scaleIdx]}` : words);
      }
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

const WORD_NUM: Record<string, number> = {
  nol: 0,
  satu: 1,
  se: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  seratus: 100,
  seribu: 1000,
};

const WORD_SCALE: Record<string, number> = {
  ribu: 1_000,
  juta: 1_000_000,
  miliar: 1_000_000_000,
  milyar: 1_000_000_000,
  triliun: 1_000_000_000_000,
};

export function terbilangToNumber(raw: string): number | null {
  const tokens = raw
    .toLowerCase()
    .replace(/rupiah/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0] === 'nol') return 0;

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const tok of tokens) {
    if (tok === 'seribu') {
      current += 1000;
      total += current;
      current = 0;
      matchedAny = true;
    } else if (tok === 'seratus') {
      current += 100;
      matchedAny = true;
    } else if (tok in WORD_NUM) {
      current += WORD_NUM[tok];
      matchedAny = true;
    } else if (tok === 'belas') {
      current += 10;
      matchedAny = true;
    } else if (tok === 'puluh') {
      const last = current % 10;
      current = current - last + (last === 0 ? 10 : last * 10);
      matchedAny = true;
    } else if (tok === 'ratus') {
      const last = current % 10;
      current = current - last + (last === 0 ? 100 : last * 100);
      matchedAny = true;
    } else if (tok in WORD_SCALE) {
      const scaleVal = WORD_SCALE[tok];
      total += (current === 0 ? 1 : current) * scaleVal;
      current = 0;
      matchedAny = true;
    } else {
      return null;
    }
  }

  return matchedAny ? total + current : null;
}

const ROMAN_PAIRS: ReadonlyArray<[number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

function toRoman(num: number): string | null {
  if (!Number.isInteger(num) || num < 1 || num > 3999) return null;
  let rem = num;
  let out = '';
  for (const [val, sym] of ROMAN_PAIRS) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

function fromRoman(raw: string): number | null {
  const s = raw.trim().toUpperCase();
  if (!s || !/^[IVXLCDM]+$/.test(s)) return null;
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let sum = 0;
  for (let i = 0; i < s.length; i += 1) {
    const cur = values[s[i]];
    const next = values[s[i + 1]] ?? 0;
    sum += cur < next ? -cur : cur;
  }
  return toRoman(sum) === s ? sum : null;
}

export default function NumberWordsTool() {
  const [activeTab, setActiveTab] = useState<TabMode>('terbilang');

  // Tab 1: Terbilang Rupiah
  const [amountInput, setAmountInput] = useState('1250000');
  const [wordsInput, setWordsInput] = useState('Satu juta dua ratus lima puluh ribu rupiah');
  const [caseStyle, setCaseStyle] = useState<CaseStyle>('sentence');
  const [withCurrency, setWithCurrency] = useState(true);
  const [copiedWords, setCopiedWords] = useState(false);

  // Tab 2: Radix & Roman
  const [decStr, setDecStr] = useState('2027');
  const [binStr, setBinStr] = useState('11111101011');
  const [octStr, setOctStr] = useState('3753');
  const [hexStr, setHexStr] = useState('7EB');
  const [romStr, setRomStr] = useState('MMXXVII');
  const [radixError, setRadixError] = useState<string | null>(null);

  const parsedNum = useMemo(() => {
    const digitsOnly = amountInput.replace(/[^\d]/g, '').slice(0, 15);
    if (!digitsOnly) return 0;
    return Number.parseInt(digitsOnly, 10) || 0;
  }, [amountInput]);

  const formattedTerbilang = useMemo(() => {
    const base = numberToTerbilang(parsedNum);
    const full = withCurrency ? `${base} rupiah` : base;
    if (caseStyle === 'upper') return full.toUpperCase();
    return full.charAt(0).toUpperCase() + full.slice(1);
  }, [caseStyle, parsedNum, withCurrency]);

  const handleAmountChange = (val: string) => {
    setAmountInput(val);
    const digitsOnly = val.replace(/[^\d]/g, '').slice(0, 15);
    const num = digitsOnly ? Number.parseInt(digitsOnly, 10) || 0 : 0;
    const text = `${numberToTerbilang(num)}${withCurrency ? ' rupiah' : ''}`;
    setWordsInput(text.charAt(0).toUpperCase() + text.slice(1));
  };

  const handleWordsChange = (val: string) => {
    setWordsInput(val);
    const parsed = terbilangToNumber(val);
    if (parsed !== null && parsed <= 999_999_999_999_999) {
      setAmountInput(String(parsed));
    }
  };

  const syncAllFromInt = (val: number, source: 'dec' | 'bin' | 'oct' | 'hex' | 'rom') => {
    setRadixError(null);
    if (!Number.isSafeInteger(val) || val < 0) {
      setRadixError('Masukkan bilangan bulat non-negatif yang valid.');
      return;
    }
    if (source !== 'dec') setDecStr(String(val));
    if (source !== 'bin') setBinStr(val.toString(2));
    if (source !== 'oct') setOctStr(val.toString(8));
    if (source !== 'hex') setHexStr(val.toString(16).toUpperCase());
    if (source !== 'rom') {
      const roman = toRoman(val);
      setRomStr(roman ?? 'Di luar rentang (1-3999)');
    }
  };

  return (
    <SpotlightCard className="space-y-5 p-5 sm:p-6">
      <div role="tablist" aria-label="Mode Terbilang dan Basis Angka" className="grid grid-cols-2 gap-2 sm:max-w-md">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'terbilang'}
          onClick={() => setActiveTab('terbilang')}
          className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
            activeTab === 'terbilang'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Terbilang Rupiah
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'radix'}
          onClick={() => setActiveTab('radix')}
          className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
            activeTab === 'radix'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Basis & Romawi
        </button>
      </div>

      {activeTab === 'terbilang' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label
                htmlFor="terbilang-number-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Nominal Angka (Maks 15 Digit / Triliunan)
              </label>
              <input
                id="terbilang-number-input"
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder="Contoh: 1250000"
                className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-base font-bold text-[var(--text-primary)]"
              />
              <p className="font-mono-tabular mt-1.5 text-xs text-[var(--text-secondary)]">
                Format Rupiah: {formatRupiah(parsedNum)}
              </p>
            </div>

            <div>
              <label
                htmlFor="terbilang-words-reverse"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Atau Ketik Teks Terbilang ke Angka
              </label>
              <input
                id="terbilang-words-reverse"
                type="text"
                value={wordsInput}
                onChange={(e) => handleWordsChange(e.target.value)}
                placeholder="Contoh: dua juta lima ratus ribu"
                className="min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCaseStyle(caseStyle === 'sentence' ? 'upper' : 'sentence')}
              className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Huruf: {caseStyle === 'sentence' ? 'Kapital Awal' : 'HURUF BESAR'}
            </button>

            <button
              type="button"
              aria-pressed={withCurrency}
              onClick={() => setWithCurrency((prev) => !prev)}
              className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                withCurrency
                  ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
              }`}
            >
              Akhiran "rupiah": {withCurrency ? 'Ya' : 'Tidak'}
            </button>

            <button
              type="button"
              onClick={() => handleAmountChange('1250000')}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              1.250.000
            </button>
            <button
              type="button"
              onClick={() => handleAmountChange('2500000000')}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              2,5 Miliar
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Hasil Terbilang Bahasa Indonesia
            </p>
            <p
              aria-live="polite"
              className="text-base font-bold leading-relaxed text-[var(--text-primary)] sm:text-lg"
            >
              {formattedTerbilang}
            </p>
            <button
              type="button"
              onClick={async () => {
                if (await copyPlainText(formattedTerbilang)) {
                  setCopiedWords(true);
                  window.setTimeout(() => setCopiedWords(false), 1600);
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              {copiedWords ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Salin Terbilang</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {radixError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-xs font-semibold text-[var(--status-err-fg)]"
            >
              {radixError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="radix-dec"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Desimal (Basis 10)
              </label>
              <input
                id="radix-dec"
                type="text"
                inputMode="numeric"
                value={decStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setDecStr(v);
                  if (!/^\d+$/.test(v.trim())) {
                    setRadixError('Desimal hanya menerima angka 0-9.');
                    return;
                  }
                  syncAllFromInt(Number.parseInt(v.trim(), 10), 'dec');
                }}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="radix-bin"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Biner (Basis 2)
              </label>
              <input
                id="radix-bin"
                type="text"
                value={binStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setBinStr(v);
                  if (!/^[01]+$/.test(v.trim())) {
                    setRadixError('Biner hanya menerima angka 0 dan 1.');
                    return;
                  }
                  syncAllFromInt(Number.parseInt(v.trim(), 2), 'bin');
                }}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="radix-oct"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Oktal (Basis 8)
              </label>
              <input
                id="radix-oct"
                type="text"
                value={octStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setOctStr(v);
                  if (!/^[0-7]+$/.test(v.trim())) {
                    setRadixError('Oktal hanya menerima digit 0 sampai 7.');
                    return;
                  }
                  syncAllFromInt(Number.parseInt(v.trim(), 8), 'oct');
                }}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="radix-hex"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Heksadesimal (Basis 16)
              </label>
              <input
                id="radix-hex"
                type="text"
                value={hexStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setHexStr(v);
                  if (!/^[0-9a-fA-F]+$/.test(v.trim())) {
                    setRadixError('Heksadesimal hanya menerima 0-9 dan A-F.');
                    return;
                  }
                  syncAllFromInt(Number.parseInt(v.trim(), 16), 'hex');
                }}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm uppercase text-[var(--text-primary)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="radix-roman"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Angka Romawi (1 sampai 3999)
              </label>
              <input
                id="radix-roman"
                type="text"
                value={romStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setRomStr(v);
                  const val = fromRoman(v);
                  if (val === null) {
                    setRadixError('Format Romawi tidak valid (gunakan I, V, X, L, C, D, M untuk 1-3999).');
                    return;
                  }
                  syncAllFromInt(val, 'rom');
                }}
                className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm uppercase text-[var(--text-primary)]"
              />
            </div>
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}
