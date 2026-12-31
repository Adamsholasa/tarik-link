import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { triggerDataUrlDownload } from '../utils/browserHelpers';

type SnippetThemeId = 'paper' | 'ink' | 'slate';

interface SnippetTheme {
  id: SnippetThemeId;
  label: string;
  backdrop: string;
  cardBg: string;
  cardBorder: string;
  headerText: string;
  text: string;
  keyword: string;
  string: string;
  comment: string;
  number: string;
}

const SNIPPET_THEMES: ReadonlyArray<SnippetTheme> = [
  {
    id: 'paper',
    label: 'Warm Paper',
    backdrop: '#E5DEC9',
    cardBg: '#FFFDF8',
    cardBorder: '#D5CFC3',
    headerText: '#57534E',
    text: '#181715',
    keyword: '#C2410C',
    string: '#15803D',
    comment: '#78716C',
    number: '#9A3412',
  },
  {
    id: 'ink',
    label: 'Dark Ink',
    backdrop: '#2A2825',
    cardBg: '#141413',
    cardBorder: '#3A3834',
    headerText: '#B8B2A6',
    text: '#F5F3EE',
    keyword: '#FB923C',
    string: '#86EFAC',
    comment: '#8C8579',
    number: '#FDBA74',
  },
  {
    id: 'slate',
    label: 'Slate',
    backdrop: '#CBD5E1',
    cardBg: '#0F172A',
    cardBorder: '#334155',
    headerText: '#94A3B8',
    text: '#E2E8F0',
    keyword: '#F97316',
    string: '#4ADE80',
    comment: '#64748B',
    number: '#FBBF24',
  },
];

const SAMPLE_CODE = `async function inspectMedia(url: string) {
  const res = await fetch("/api/inspect", {
    method: "POST",
    body: JSON.stringify({ url, mode: "auto" }),
  });
  return res.json();
}`;

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|async|await|return|if|else|for|while|import|from|export|default|type|interface|def|class|try|except|true|false|null|None|True|False)\b|\b\d+(?:\.\d+)?\b|\s+|[^\s])/g;

interface HighlightSpan {
  text: string;
  color: string;
}

function tokenizeLine(line: string, theme: SnippetTheme): HighlightSpan[] {
  if (!line) {
    return [{ text: ' ', color: theme.text }];
  }
  const spans: HighlightSpan[] = [];
  const matches = line.match(TOKEN_RE) ?? [line];

  for (const token of matches) {
    if (token.startsWith('//') || token.startsWith('#')) {
      spans.push({ text: token, color: theme.comment });
    } else if (
      (token.startsWith('"') && token.endsWith('"')) ||
      (token.startsWith("'") && token.endsWith("'")) ||
      (token.startsWith('`') && token.endsWith('`'))
    ) {
      spans.push({ text: token, color: theme.string });
    } else if (/^\d/.test(token)) {
      spans.push({ text: token, color: theme.number });
    } else if (
      /^(const|let|var|function|async|await|return|if|else|for|while|import|from|export|default|type|interface|def|class|try|except|true|false|null|None|True|False)$/.test(
        token,
      )
    ) {
      spans.push({ text: token, color: theme.keyword });
    } else {
      spans.push({ text: token, color: theme.text });
    }
  }
  return spans;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export default function CodeSnippetTool() {
  const [code, setCode] = useState(SAMPLE_CODE);
  const [filename, setFilename] = useState('inspect.ts');
  const [themeId, setThemeId] = useState<SnippetThemeId>('ink');
  const [padding, setPadding] = useState<24 | 40 | 56>(40);
  const [showDots, setShowDots] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeTheme = SNIPPET_THEMES.find((t) => t.id === themeId) ?? SNIPPET_THEMES[1];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const dpr = 2;
    const fontSize = 15;
    const lineHeight = 24;
    const codeLines = (code || '// Ketik cuplikan kode...').replace(/\t/g, '  ').split(/\r?\n/);

    ctx.font = `500 ${fontSize}px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`;
    let maxLineWidth = 340;
    for (const line of codeLines) {
      maxLineWidth = Math.max(maxLineWidth, ctx.measureText(line).width);
    }

    const innerPadX = 24;
    const headerHeight = showDots || filename.trim() ? 42 : 14;
    const cardW = Math.min(920, Math.max(400, Math.ceil(maxLineWidth) + innerPadX * 2));
    const cardH = headerHeight + codeLines.length * lineHeight + 24;

    const totalW = cardW + padding * 2;
    const totalH = cardH + padding * 2;

    canvas.width = totalW * dpr;
    canvas.height = totalH * dpr;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer frame backdrop
    ctx.fillStyle = activeTheme.backdrop;
    ctx.fillRect(0, 0, totalW, totalH);

    // Window card
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, padding, padding, cardW, cardH, 16);
    ctx.fillStyle = activeTheme.cardBg;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = activeTheme.cardBorder;
    ctx.stroke();

    if (showDots) {
      const dots = ['#EF4444', '#F59E0B', '#22C55E'];
      dots.forEach((dotColor, idx) => {
        ctx.beginPath();
        ctx.arc(padding + 22 + idx * 19, padding + 22, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();
      });
    }

    if (filename.trim()) {
      ctx.font = '600 12px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
      ctx.fillStyle = activeTheme.headerText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(filename.trim(), padding + cardW / 2, padding + 22, cardW - 140);
    }

    ctx.font = `500 ${fontSize}px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    codeLines.forEach((line, rowIdx) => {
      const y = padding + headerHeight + rowIdx * lineHeight;
      let x = padding + innerPadX;
      const spans = tokenizeLine(line, activeTheme);
      for (const span of spans) {
        if (x > padding + cardW - innerPadX) {
          break;
        }
        ctx.fillStyle = span.color;
        ctx.fillText(span.text, x, y);
        x += ctx.measureText(span.text).width;
      }
    });

    ctx.restore();
  }, [activeTheme, code, filename, padding, showDots]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const base = (filename.trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'snippet').replace(
      /\.[^.]+$/,
      '',
    );
    triggerDataUrlDownload(canvas.toDataURL('image/png'), `${base}-snippet.png`);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-5">
        <div>
          <label
            htmlFor="snippet-filename"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Nama File (Opsional)
          </label>
          <input
            id="snippet-filename"
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="contoh: main.ts"
            className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div>
          <label
            htmlFor="snippet-code-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Potongan Kode
          </label>
          <textarea
            id="snippet-code-input"
            rows={8}
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Tempel kode Anda di sini..."
            className="font-mono-tabular w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          />
        </div>

        <div>
          <span className="mb-2 block text-sm font-semibold text-[var(--text-primary)]">
            Tema Kartu
          </span>
          <div className="grid grid-cols-3 gap-2">
            {SNIPPET_THEMES.map((item) => {
              const active = themeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setThemeId(item.id)}
                  className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="snippet-padding"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Padding Latar
            </label>
            <select
              id="snippet-padding"
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value) as 24 | 40 | 56)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value={24}>Ringkas (24 px)</option>
              <option value={40}>Standar (40 px)</option>
              <option value={56}>Lega (56 px)</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              role="switch"
              aria-checked={showDots}
              onClick={() => setShowDots((prev) => !prev)}
              className={`min-h-[46px] w-full rounded-xl border px-3 text-xs font-semibold transition-colors ${
                showDots
                  ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
              }`}
            >
              Tombol Jendela: {showDots ? 'Tampil' : 'Sembunyi'}
            </button>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-7">
        <p className="text-sm font-bold text-[var(--text-primary)]">
          Pratinjau Kartu Kode (2x HD)
        </p>

        <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-2">
          <canvas
            ref={canvasRef}
            aria-label="Pratinjau kartu cuplikan kode"
            className="mx-auto block h-auto max-w-full rounded-lg"
          />
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Unduh PNG (2x DPR)</span>
        </button>
      </SpotlightCard>
    </div>
  );
}
