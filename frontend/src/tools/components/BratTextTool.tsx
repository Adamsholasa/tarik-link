import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { triggerDataUrlDownload } from '../utils/browserHelpers';

interface BratPreset {
  id: string;
  label: string;
  bg: string;
  fg: string;
}

const BRAT_PRESETS: ReadonlyArray<BratPreset> = [
  { id: 'lime', label: 'Hijau Klasik', bg: '#8ACE00', fg: '#0A0A0A' },
  { id: 'paper', label: 'Warm Paper', bg: '#F5F2EB', fg: '#181715' },
  { id: 'white', label: 'Putih Minimal', bg: '#FFFFFF', fg: '#000000' },
  { id: 'dark', label: 'Gelap', bg: '#141413', fg: '#F5F3EE' },
];

type AlignMode = 'center' | 'left' | 'justify';

function wrapParagraphs(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = rawText.split(/\r?\n/);

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines;
}

export default function BratTextTool() {
  const [text, setText] = useState('tarik link tools');
  const [bgColor, setBgColor] = useState('#8ACE00');
  const [fgColor, setFgColor] = useState('#0A0A0A');
  const [fontScale, setFontScale] = useState(88);
  const [align, setAlign] = useState<AlignMode>('center');
  const [lowercase, setLowercase] = useState(true);
  const [softBlur, setSoftBlur] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const size = 1080;
    const padding = 96;
    const contentWidth = size - padding * 2;
    const maxHeight = size - padding * 2;

    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, size, size);

    const rendered = (lowercase ? text.toLowerCase() : text).trim() || 'tulis teks di sini';

    // Shrink font dynamically if wrapped lines exceed vertical canvas budget.
    let fontSize = Math.round((fontScale / 100) * 150) + 32;
    let lines: string[] = [];
    let lineHeight = 0;

    while (fontSize >= 28) {
      ctx.font = `500 ${fontSize}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      lines = wrapParagraphs(ctx, rendered, contentWidth);
      lineHeight = fontSize * 1.12;
      if (lines.length * lineHeight <= maxHeight) {
        break;
      }
      fontSize -= 4;
    }

    ctx.fillStyle = fgColor;
    ctx.textBaseline = 'middle';
    if (softBlur && typeof ctx.filter === 'string') {
      ctx.filter = 'blur(1.1px)';
    } else {
      ctx.filter = 'none';
    }

    const totalTextHeight = lines.length * lineHeight;
    const startY = (size - totalTextHeight) / 2 + lineHeight / 2;

    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      if (align === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText(line, padding, y);
      } else if (align === 'justify' && idx < lines.length - 1 && line.includes(' ')) {
        const words = line.split(' ');
        const wordsWidth = words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
        const gap = (contentWidth - wordsWidth) / Math.max(1, words.length - 1);
        ctx.textAlign = 'left';
        let xCursor = padding;
        for (const word of words) {
          ctx.fillText(word, xCursor, y);
          xCursor += ctx.measureText(word).width + gap;
        }
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(line, size / 2, y);
      }
    });

    ctx.restore();
  }, [align, bgColor, fgColor, fontScale, lowercase, softBlur, text]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    triggerDataUrlDownload(canvas.toDataURL('image/png'), 'brat-text.png');
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-6">
        <div>
          <label
            htmlFor="brat-text-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Teks Brat
          </label>
          <textarea
            id="brat-text-input"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ketik kalimat singkat..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>

        <div>
          <span className="mb-2 block text-sm font-semibold text-[var(--text-primary)]">
            Preset Warna
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BRAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setBgColor(preset.bg);
                  setFgColor(preset.fg);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: preset.bg }}
                  className="h-4 w-4 shrink-0 rounded-full border border-[var(--border-default)]"
                />
                <span className="truncate">{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="brat-align"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Perataan Teks
            </label>
            <select
              id="brat-align"
              value={align}
              onChange={(e) => setAlign(e.target.value as AlignMode)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value="center">Tengah (Center)</option>
              <option value="left">Rata Kiri</option>
              <option value="justify">Rata Kiri-Kanan</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="brat-size"
              className="mb-1.5 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Skala Huruf</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {fontScale}%
              </span>
            </label>
            <input
              id="brat-size"
              type="range"
              min={30}
              max={130}
              value={fontScale}
              onChange={(e) => setFontScale(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            role="switch"
            aria-checked={lowercase}
            onClick={() => setLowercase((prev) => !prev)}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
              lowercase
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
            }`}
          >
            Huruf kecil otomatis: {lowercase ? 'Aktif' : 'Nonaktif'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={softBlur}
            onClick={() => setSoftBlur((prev) => !prev)}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
              softBlur
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
            }`}
          >
            Efek blur khas: {softBlur ? 'Aktif' : 'Nonaktif'}
          </button>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col items-center p-4 sm:p-5 lg:col-span-6">
        <p className="mb-3 self-start text-sm font-bold text-[var(--text-primary)]">
          Hasil Canvas (1080 x 1080 px)
        </p>

        <div className="w-full max-w-[340px] overflow-hidden rounded-2xl border border-[var(--border-soft)]">
          <canvas
            ref={canvasRef}
            width={1080}
            height={1080}
            aria-label="Pratinjau teks brat"
            className="block aspect-square h-auto w-full"
          />
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="mt-4 inline-flex min-h-[48px] w-full max-w-[340px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Unduh PNG (1080px)</span>
        </button>
      </SpotlightCard>
    </div>
  );
}
