import { useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

const SAMPLE_JSON = `{
  "app": "sholix",
  "mode": "client-side",
  "fitur": ["Downloader", "QR Code", "JSON Formatter"],
  "aktif": true
}`;

function parseJsonWithDetails(raw: string): {
  parsed?: unknown;
  error?: string;
} {
  try {
    return { parsed: JSON.parse(raw) };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Sintaks JSON tidak valid.';
    const posMatch = rawMsg.match(/position\s+(\d+)/i);
    if (posMatch) {
      const idx = Number(posMatch[1]);
      const upToPos = raw.slice(0, idx);
      const line = upToPos.split('\n').length;
      const col = idx - upToPos.lastIndexOf('\n');
      return {
        error: `Kesalahan JSON pada baris ${line}, kolom ${col}: ${rawMsg}`,
      };
    }
    return { error: `Kesalahan JSON: ${rawMsg}` };
  }
}

export default function JsonFormatterTool() {
  const [input, setInput] = useState(SAMPLE_JSON);
  const [indent, setIndent] = useState<2 | 4>(2);
  const [output, setOutput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runTransform = (mode: 'format' | 'minify' | 'validate') => {
    setCopied(false);
    setStatusMsg(null);
    if (!input.trim()) {
      setErrorMsg('Masukkan teks JSON terlebih dahulu.');
      setOutput('');
      return;
    }

    const result = parseJsonWithDetails(input);
    if (result.error !== undefined) {
      setErrorMsg(result.error);
      setOutput('');
      return;
    }

    setErrorMsg(null);
    if (mode === 'validate') {
      const formatted = JSON.stringify(result.parsed, null, indent);
      setOutput(formatted);
      setStatusMsg('JSON valid tanpa error sintaks.');
      return;
    }

    if (mode === 'minify') {
      const minified = JSON.stringify(result.parsed);
      setOutput(minified);
      setStatusMsg(`Berhasil dipadatkan (${minified.length} karakter).`);
      return;
    }

    const formatted = JSON.stringify(result.parsed, null, indent);
    setOutput(formatted);
    setStatusMsg(`Berhasil dirapikan dengan indent ${indent} spasi.`);
  };

  const handleCopy = async () => {
    const target = output || input;
    if (!target.trim()) {
      return;
    }
    const ok = await copyPlainText(target);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <SpotlightCard className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => runTransform('format')}
            className="min-h-[44px] rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Format / Rapikan
          </button>
          <button
            type="button"
            onClick={() => runTransform('minify')}
            className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Minify
          </button>
          <button
            type="button"
            onClick={() => runTransform('validate')}
            className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Validasi
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="json-indent-select" className="text-xs font-semibold text-[var(--text-secondary)]">
            Indentasi:
          </label>
          <select
            id="json-indent-select"
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value) as 2 | 4)}
            className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
          >
            <option value={2}>2 Spasi</option>
            <option value={4}>4 Spasi</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setInput('');
              setOutput('');
              setErrorMsg(null);
              setStatusMsg(null);
            }}
            aria-label="Bersihkan JSON"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Bersihkan</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-sm font-semibold text-[var(--status-err-fg)]"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && !errorMsg && (
        <div
          role="status"
          className="rounded-xl border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] p-3 text-sm font-semibold text-[var(--status-ok-fg)]"
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <label
            htmlFor="json-raw-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Input JSON
          </label>
          <textarea
            id="json-raw-input"
            rows={12}
            spellCheck={false}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tempel kode JSON di sini..."
            className="font-mono-tabular w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          />
        </div>

        <div>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <label
              htmlFor="json-formatted-output"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Output Terformat
            </label>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Salin</span>
                </>
              )}
            </button>
          </div>
          <textarea
            id="json-formatted-output"
            rows={12}
            readOnly
            spellCheck={false}
            value={output}
            placeholder="Klik Format, Minify, atau Validasi untuk melihat hasil..."
            className="font-mono-tabular w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          />
        </div>
      </div>
    </SpotlightCard>
  );
}
