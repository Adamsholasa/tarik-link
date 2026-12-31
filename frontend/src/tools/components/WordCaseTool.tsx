import { useMemo, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

type CaseKind = 'upper' | 'lower' | 'title' | 'camel' | 'snake' | 'kebab' | 'slug';

function splitWords(raw: string): string[] {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function convertCase(raw: string, kind: CaseKind): string {
  if (!raw.trim()) {
    return '';
  }
  switch (kind) {
    case 'upper':
      return raw.toUpperCase();
    case 'lower':
      return raw.toLowerCase();
    case 'title':
      return raw.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    case 'camel': {
      const words = splitWords(raw).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
      return words
        .map((w, i) =>
          i === 0
            ? w.toLowerCase()
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join('');
    }
    case 'snake': {
      const words = splitWords(raw).map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
      return words.join('_');
    }
    case 'kebab': {
      const words = splitWords(raw).map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
      return words.join('-');
    }
    case 'slug':
      return raw
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/[\s_-]+/g, '-');
  }
}

const CASE_ACTIONS: ReadonlyArray<{ kind: CaseKind; label: string }> = [
  { kind: 'upper', label: 'UPPERCASE' },
  { kind: 'lower', label: 'lowercase' },
  { kind: 'title', label: 'Title Case' },
  { kind: 'camel', label: 'camelCase' },
  { kind: 'snake', label: 'snake_case' },
  { kind: 'kebab', label: 'kebab-case' },
  { kind: 'slug', label: 'slug-url' },
];

export default function WordCaseTool() {
  const [text, setText] = useState(
    'Universal Link Downloader memudahkan analisis dan konversi teks cepat di browser.',
  );
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const charsWithSpaces = text.length;
    const charsWithoutSpaces = text.replace(/\s/g, '').length;
    const sentences = trimmed
      ? text
          .split(/[.!?]+/)
          .map((s) => s.trim())
          .filter(Boolean).length
      : 0;
    const paragraphs = trimmed
      ? text
          .split(/\n+/)
          .map((p) => p.trim())
          .filter(Boolean).length
      : 0;
    const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;

    return {
      words,
      charsWithSpaces,
      charsWithoutSpaces,
      sentences,
      paragraphs,
      readingMinutes,
    };
  }, [text]);

  const handleApplyCase = (kind: CaseKind) => {
    setText((prev) => convertCase(prev, kind));
    setCopied(false);
  };

  const handleCopy = async () => {
    if (!text.trim()) {
      return;
    }
    if (await copyPlainText(text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Kata', value: stats.words },
          { label: 'Karakter', value: stats.charsWithSpaces },
          { label: 'Tanpa Spasi', value: stats.charsWithoutSpaces },
          { label: 'Kalimat', value: stats.sentences },
          { label: 'Paragraf', value: stats.paragraphs },
          { label: 'Waktu Baca', value: stats.readingMinutes ? `~${stats.readingMinutes} mnt` : '0 mnt' },
        ].map((metric) => (
          <SpotlightCard key={metric.label} className="p-3 text-center">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">{metric.label}</p>
            <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
              {metric.value}
            </p>
          </SpotlightCard>
        ))}
      </div>

      <SpotlightCard className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="word-case-textarea"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Teks Sumber
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!text.trim()}
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] disabled:opacity-45"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Salin Teks</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setText('');
                setCopied(false);
              }}
              aria-label="Bersihkan teks"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Hapus</span>
            </button>
          </div>
        </div>

        <textarea
          id="word-case-textarea"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ketik atau tempel paragraf Anda di sini..."
          className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-sm leading-relaxed text-[var(--text-primary)]"
        />

        <div>
          <span className="mb-2 block text-sm font-semibold text-[var(--text-primary)]">
            Konversi Format Huruf Instan
          </span>
          <div className="flex flex-wrap gap-2">
            {CASE_ACTIONS.map((act) => (
              <button
                key={act.kind}
                type="button"
                onClick={() => handleApplyCase(act.kind)}
                className="font-mono-tabular min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
              >
                {act.label}
              </button>
            ))}
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
