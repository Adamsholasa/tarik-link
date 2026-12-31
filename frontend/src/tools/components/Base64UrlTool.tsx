import { useState, type ChangeEvent } from 'react';
import { ArrowLeftRight, Check, Copy, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { copyPlainText } from '../utils/browserHelpers';

type TabMode = 'text' | 'file';
type TextCodec = 'base64' | 'url';

function encodeUtf8Base64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function decodeUtf8Base64(encoded: string): string {
  const cleaned = encoded.trim().replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export default function Base64UrlTool() {
  const [tab, setTab] = useState<TabMode>('text');
  const [codec, setCodec] = useState<TextCodec>('base64');
  const [input, setInput] = useState('https://tarik-link.vercel.app/#tools');
  const [output, setOutput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  const [fileInfo, setFileInfo] = useState<{ name: string; size: number; type: string } | null>(null);
  const [dataUri, setDataUri] = useState('');
  const [copiedFile, setCopiedFile] = useState(false);

  const runEncode = () => {
    setErrorMsg(null);
    setCopiedText(false);
    try {
      setOutput(codec === 'base64' ? encodeUtf8Base64(input) : encodeURIComponent(input));
    } catch {
      setErrorMsg('Gagal melakukan encode pada teks ini.');
    }
  };

  const runDecode = () => {
    setErrorMsg(null);
    setCopiedText(false);
    try {
      setOutput(codec === 'base64' ? decodeUtf8Base64(input) : decodeURIComponent(input.trim()));
    } catch {
      setErrorMsg(
        codec === 'base64'
          ? 'String Base64 tidak valid atau bukan teks UTF-8 yang utuh.'
          : 'Format URL encoding tidak valid (cek karakter persen %).',
      );
    }
  };

  const handleSwap = () => {
    if (!output) {
      return;
    }
    setInput(output);
    setOutput(input);
    setErrorMsg(null);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setErrorMsg(null);
    setCopiedFile(false);

    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Pilih file di bawah 8 MB agar browser tetap ringan saat membuat Data URI.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setFileInfo({ name: file.name, size: file.size, type: file.type || 'application/octet-stream' });
      setDataUri(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      setErrorMsg('Gagal membaca file ke Base64.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <SpotlightCard className="space-y-4 p-4 sm:p-5">
      <div role="tablist" aria-label="Mode Base64 dan URL" className="flex gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          onClick={() => {
            setTab('text');
            setErrorMsg(null);
          }}
          className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
            tab === 'text'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Teks (Base64 & URL)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'file'}
          onClick={() => {
            setTab('file');
            setErrorMsg(null);
          }}
          className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
            tab === 'file'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          File ke Base64
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-sm font-semibold text-[var(--status-err-fg)]"
        >
          {errorMsg}
        </div>
      )}

      {tab === 'text' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCodec('base64')}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                  codec === 'base64'
                    ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                }`}
              >
                Base64 UTF-8
              </button>
              <button
                type="button"
                onClick={() => setCodec('url')}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                  codec === 'url'
                    ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                }`}
              >
                URL Encode
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={runEncode}
                className="min-h-[44px] rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Encode
              </button>
              <button
                type="button"
                onClick={runDecode}
                className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Decode
              </button>
              <button
                type="button"
                disabled={!output}
                onClick={handleSwap}
                aria-label="Tukar input dan output"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-45"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                <span>Tukar</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label
                htmlFor="b64-text-input"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Input
              </label>
              <textarea
                id="b64-text-input"
                rows={7}
                spellCheck={false}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="font-mono-tabular w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-xs text-[var(--text-primary)] sm:text-sm"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="b64-text-output"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Hasil
                </label>
                <button
                  type="button"
                  disabled={!output}
                  onClick={async () => {
                    if (await copyPlainText(output)) {
                      setCopiedText(true);
                      window.setTimeout(() => setCopiedText(false), 1600);
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-45"
                >
                  {copiedText ? (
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
                id="b64-text-output"
                rows={7}
                readOnly
                spellCheck={false}
                value={output}
                placeholder="Klik Encode atau Decode untuk melihat hasil..."
                className="font-mono-tabular w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3 text-xs text-[var(--text-primary)] sm:text-sm"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <label
            htmlFor="b64-file-input"
            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Pilih File atau Gambar Lokal (Maks 8 MB)</span>
          </label>
          <input
            id="b64-file-input"
            type="file"
            onChange={handleFileChange}
            className="sr-only"
          />

          {fileInfo && dataUri && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  {fileInfo.name} ({formatFilesize(fileInfo.size)})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    if (await copyPlainText(dataUri)) {
                      setCopiedFile(true);
                      window.setTimeout(() => setCopiedFile(false), 1600);
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)]"
                >
                  {copiedFile ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Data URI Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Data URI</span>
                    </>
                  )}
                </button>
              </div>

              <label
                htmlFor="b64-file-output"
                className="block text-sm font-semibold text-[var(--text-primary)]"
              >
                Hasil Data URI
              </label>
              <textarea
                id="b64-file-output"
                rows={6}
                readOnly
                spellCheck={false}
                value={dataUri}
                className="font-mono-tabular w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3 text-xs text-[var(--text-primary)]"
              />
            </div>
          )}
        </div>
      )}
    </SpotlightCard>
  );
}
