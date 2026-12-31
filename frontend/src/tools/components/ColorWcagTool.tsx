import { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex) ?? '#000000';
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) {
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
    } else if (max === gn) {
      h = (bn - rn) / d + 2;
    } else {
      h = (rn - gn) / d + 4;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function relativeLuminance({ r, g, b }: RgbColor): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(hexToRgb(fgHex));
  const l2 = relativeLuminance(hexToRgb(bgHex));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export default function ColorWcagTool() {
  const [fgHex, setFgHex] = useState('#171827');
  const [fgInput, setFgInput] = useState('#171827');
  const [bgHex, setBgHex] = useState('#F5F3EE');
  const [bgInput, setBgInput] = useState('#F5F3EE');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fgRgb = useMemo(() => hexToRgb(fgHex), [fgHex]);
  const bgRgb = useMemo(() => hexToRgb(bgHex), [bgHex]);
  const fgHsl = useMemo(() => rgbToHsl(fgRgb), [fgRgb]);
  const bgHsl = useMemo(() => rgbToHsl(bgRgb), [bgRgb]);
  const ratio = useMemo(() => contrastRatio(fgHex, bgHex), [fgHex, bgHex]);

  const handleCopy = async (key: string, text: string) => {
    if (await copyPlainText(text)) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const swapColors = () => {
    setFgHex(bgHex);
    setFgInput(bgHex);
    setBgHex(fgHex);
    setBgInput(fgHex);
  };

  const fgRgbText = `rgb(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b})`;
  const fgHslText = `hsl(${fgHsl.h}, ${fgHsl.s}%, ${fgHsl.l}%)`;
  const bgRgbText = `rgb(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b})`;
  const bgHslText = `hsl(${bgHsl.h}, ${bgHsl.s}%, ${bgHsl.l}%)`;

  const wcagBadges = [
    { label: 'AA Normal (>= 4.5:1)', pass: ratio >= 4.5 },
    { label: 'AA Besar (>= 3.0:1)', pass: ratio >= 3.0 },
    { label: 'AAA Normal (>= 7.0:1)', pass: ratio >= 7.0 },
    { label: 'AAA Besar (>= 4.5:1)', pass: ratio >= 4.5 },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <label
              htmlFor="wcag-fg-hex"
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Warna Teks (Foreground)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pilih warna teks"
                value={fgHex}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setFgHex(val);
                  setFgInput(val);
                }}
                className="h-11 w-12 shrink-0 rounded-lg border border-[var(--border-default)] bg-transparent p-0.5"
              />
              <input
                id="wcag-fg-hex"
                type="text"
                value={fgInput}
                onChange={(e) => {
                  setFgInput(e.target.value);
                  const norm = normalizeHex(e.target.value);
                  if (norm) setFgHex(norm);
                }}
                className="font-mono-tabular min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-2 text-xs text-[var(--text-secondary)]">
              <button
                type="button"
                onClick={() => void handleCopy('fg-rgb', fgRgbText)}
                className="font-mono-tabular flex min-h-[44px] w-full items-center justify-between rounded-lg px-2 hover:bg-[var(--bg-subtle)]"
              >
                <span>{fgRgbText}</span>
                {copiedKey === 'fg-rgb' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('fg-hsl', fgHslText)}
                className="font-mono-tabular flex min-h-[44px] w-full items-center justify-between rounded-lg px-2 hover:bg-[var(--bg-subtle)]"
              >
                <span>{fgHslText}</span>
                {copiedKey === 'fg-hsl' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <label
              htmlFor="wcag-bg-hex"
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Warna Latar (Background)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pilih warna latar"
                value={bgHex}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setBgHex(val);
                  setBgInput(val);
                }}
                className="h-11 w-12 shrink-0 rounded-lg border border-[var(--border-default)] bg-transparent p-0.5"
              />
              <input
                id="wcag-bg-hex"
                type="text"
                value={bgInput}
                onChange={(e) => {
                  setBgInput(e.target.value);
                  const norm = normalizeHex(e.target.value);
                  if (norm) setBgHex(norm);
                }}
                className="font-mono-tabular min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-2 text-xs text-[var(--text-secondary)]">
              <button
                type="button"
                onClick={() => void handleCopy('bg-rgb', bgRgbText)}
                className="font-mono-tabular flex min-h-[44px] w-full items-center justify-between rounded-lg px-2 hover:bg-[var(--bg-subtle)]"
              >
                <span>{bgRgbText}</span>
                {copiedKey === 'bg-rgb' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('bg-hsl', bgHslText)}
                className="font-mono-tabular flex min-h-[44px] w-full items-center justify-between rounded-lg px-2 hover:bg-[var(--bg-subtle)]"
              >
                <span>{bgHslText}</span>
                {copiedKey === 'bg-hsl' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={swapColors}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          <span>Tukar Warna Teks & Latar</span>
        </button>
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-bold text-[var(--text-primary)]">Rasio Kontras WCAG</span>
          <span className="font-mono-tabular text-2xl font-bold text-[var(--accent)]">
            {ratio.toFixed(2)} : 1
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {wcagBadges.map((item) => (
            <div
              key={item.label}
              className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                item.pass
                  ? 'border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                  : 'border-[var(--status-err-fg)] bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
              }`}
            >
              {item.pass ? 'LOLOS' : 'GAGAL'} · {item.label}
            </div>
          ))}
        </div>

        <div
          style={{ backgroundColor: bgHex, color: fgHex }}
          className="rounded-xl border border-[var(--border-default)] p-4"
        >
          <p className="text-lg font-bold leading-snug">
            Contoh Judul Besar (18px+ Bold)
          </p>
          <p className="mt-1.5 text-sm leading-relaxed">
            Contoh paragraf ukuran standar untuk mengecek kenyamanan membaca kombinasi warna foreground dan background ini.
          </p>
        </div>
      </SpotlightCard>
    </div>
  );
}
