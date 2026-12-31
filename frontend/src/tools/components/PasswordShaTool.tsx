import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

function randomInt(maxExclusive: number): number {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let value = 0;
  do {
    crypto.getRandomValues(arr);
    value = arr[0];
  } while (value >= limit);
  return value % maxExclusive;
}

function generateSecurePassword(options: {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
}): string {
  const sets: string[] = [];
  if (options.upper) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (options.lower) sets.push('abcdefghijkmnopqrstuvwxyz');
  if (options.digits) sets.push('23456789');
  if (options.symbols) sets.push('!@#$%^&*-_+=?');

  if (sets.length === 0) {
    sets.push('abcdefghijkmnopqrstuvwxyz');
  }

  const combined = sets.join('');
  const chars: string[] = sets.map((set) => set[randomInt(set.length)]);

  while (chars.length < options.length) {
    chars.push(combined[randomInt(combined.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.slice(0, options.length).join('');
}

async function computeSha256Hex(raw: string): Promise<string> {
  const encoded = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function PasswordShaTool() {
  const [length, setLength] = useState(16);
  const [useUpper, setUseUpper] = useState(true);
  const [useLower, setUseLower] = useState(true);
  const [useDigits, setUseDigits] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [password, setPassword] = useState(() =>
    generateSecurePassword({ length: 16, upper: true, lower: true, digits: true, symbols: true }),
  );
  const [copiedPwd, setCopiedPwd] = useState(false);

  const [hashInput, setHashInput] = useState('tarik-link');
  const [shaHex, setShaHex] = useState('');
  const [upperHex, setUpperHex] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const regeneratePassword = useCallback(
    (nextLen = length, upper = useUpper, lower = useLower, digits = useDigits, symbols = useSymbols) => {
      setPassword(
        generateSecurePassword({
          length: nextLen,
          upper,
          lower,
          digits,
          symbols,
        }),
      );
      setCopiedPwd(false);
    },
    [length, useDigits, useLower, useSymbols, useUpper],
  );

  useEffect(() => {
    let cancelled = false;
    if (!hashInput) {
      setShaHex('');
      return;
    }
    void computeSha256Hex(hashInput).then((hex) => {
      if (!cancelled) {
        setShaHex(hex);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hashInput]);

  const strengthLabel =
    length >= 16 && [useUpper, useLower, useDigits, useSymbols].filter(Boolean).length >= 3
      ? 'Sangat Kuat'
      : length >= 12
        ? 'Kuat'
        : 'Standar';

  const displayedHash = upperHex ? shaHex.toUpperCase() : shaHex;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            Password Generator
          </h3>
          <span className="rounded-lg bg-[var(--status-ok-bg)] px-2.5 py-1 text-xs font-bold text-[var(--status-ok-fg)]">
            {strengthLabel}
          </span>
        </div>

        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3">
          <p
            aria-label="Password acak yang dihasilkan"
            className="font-mono-tabular break-all text-base font-bold text-[var(--text-primary)]"
          >
            {password}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => regeneratePassword()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Buat Ulang</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (await copyPlainText(password)) {
                setCopiedPwd(true);
                window.setTimeout(() => setCopiedPwd(false), 1800);
              }
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {copiedPwd ? (
              <>
                <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Salin Password</span>
              </>
            )}
          </button>
        </div>

        <div>
          <label
            htmlFor="pwd-length-range"
            className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
          >
            <span>Panjang Karakter</span>
            <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
              {length} karakter
            </span>
          </label>
          <input
            id="pwd-length-range"
            type="range"
            min={8}
            max={64}
            value={length}
            onChange={(e) => {
              const next = Number(e.target.value);
              setLength(next);
              regeneratePassword(next);
            }}
            className="h-11 w-full accent-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Huruf Besar (A-Z)', active: useUpper, toggle: () => setUseUpper((v) => !v) },
            { label: 'Huruf Kecil (a-z)', active: useLower, toggle: () => setUseLower((v) => !v) },
            { label: 'Angka (0-9)', active: useDigits, toggle: () => setUseDigits((v) => !v) },
            { label: 'Simbol (!@#)', active: useSymbols, toggle: () => setUseSymbols((v) => !v) },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              role="switch"
              aria-checked={opt.active}
              onClick={opt.toggle}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                opt.active
                  ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            SHA-256 Hash Generator
          </h3>
          <button
            type="button"
            onClick={() => setHashInput(password)}
            className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Hash Password di Kiri
          </button>
        </div>

        <div>
          <label
            htmlFor="sha-input-text"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Teks yang akan di-hash
          </label>
          <textarea
            id="sha-input-text"
            rows={4}
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            placeholder="Ketik teks untuk menghitung hash SHA-256..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              Digest SHA-256 (Hex 256-bit)
            </span>
            <button
              type="button"
              onClick={() => setUpperHex((prev) => !prev)}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              {upperHex ? 'HURUF BESAR' : 'huruf kecil'}
            </button>
          </div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <p className="font-mono-tabular break-all text-xs leading-relaxed text-[var(--text-primary)]">
              {displayedHash || 'Masukkan teks untuk menampilkan hash SHA-256.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!displayedHash}
          onClick={async () => {
            if (await copyPlainText(displayedHash)) {
              setCopiedHash(true);
              window.setTimeout(() => setCopiedHash(false), 1800);
            }
          }}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
        >
          {copiedHash ? (
            <>
              <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
              <span>Hash Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Salin SHA-256 Hash</span>
            </>
          )}
        </button>
      </SpotlightCard>
    </div>
  );
}
