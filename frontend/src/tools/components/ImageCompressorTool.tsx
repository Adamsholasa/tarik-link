import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

type OutputMime = 'image/webp' | 'image/jpeg' | 'image/png';

interface CompressedItem {
  id: string;
  originalName: string;
  originalBytes: number;
  outputBytes: number;
  origWidth: number;
  origHeight: number;
  outWidth: number;
  outHeight: number;
  outputBlob: Blob;
  previewUrl: string;
  outputFilename: string;
}

async function compressSingleFile(
  file: File,
  mime: OutputMime,
  qualityPct: number,
  maxWidth: number,
): Promise<CompressedItem> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Gagal membaca gambar ${file.name}`));
      el.src = srcUrl;
    });

    const origWidth = img.naturalWidth;
    const origHeight = img.naturalHeight;
    let outWidth = origWidth;
    let outHeight = origHeight;

    if (maxWidth > 0 && origWidth > maxWidth) {
      const ratio = maxWidth / origWidth;
      outWidth = Math.round(maxWidth);
      outHeight = Math.max(1, Math.round(origHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }

    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outWidth, outHeight);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outWidth, outHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Gagal mengekspor ${file.name}`));
        },
        mime,
        mime === 'image/png' ? undefined : Math.min(1, Math.max(0.1, qualityPct / 100)),
      );
    });

    const ext = mime === 'image/webp' ? 'webp' : mime === 'image/jpeg' ? 'jpg' : 'png';
    const stem = file.name.replace(/\.[^.]+$/, '') || 'gambar';

    return {
      id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
      originalName: file.name,
      originalBytes: file.size,
      outputBytes: blob.size,
      origWidth,
      origHeight,
      outWidth,
      outHeight,
      outputBlob: blob,
      previewUrl: URL.createObjectURL(blob),
      outputFilename: `${stem}-compressed.${ext}`,
    };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export default function ImageCompressorTool() {
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [format, setFormat] = useState<OutputMime>('image/webp');
  const [qualityPct, setQualityPct] = useState(80);
  const [maxWidth, setMaxWidth] = useState<number>(1920);
  const [results, setResults] = useState<CompressedItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      results.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, [results]);

  useEffect(() => {
    if (sourceFiles.length === 0) {
      setResults([]);
      return;
    }

    let cancelled = false;
    setIsProcessing(true);
    setErrorMsg(null);

    void Promise.all(
      sourceFiles.map((file) => compressSingleFile(file, format, qualityPct, maxWidth)),
    )
      .then((nextItems) => {
        if (cancelled) {
          nextItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
          return;
        }
        setResults((prev) => {
          prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
          return nextItems;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal mengompres gambar.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsProcessing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [format, maxWidth, qualityPct, sourceFiles]);

  const handleFilesSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (picked.length === 0) {
      setErrorMsg('Pilih minimal satu file gambar (JPG, PNG, atau WebP).');
      return;
    }
    setSourceFiles((prev) => [...prev, ...picked]);
    event.target.value = '';
  };

  const clearAll = () => {
    setSourceFiles([]);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-4">
      <SpotlightCard className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="compressor-file-input"
            className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Pilih Gambar (Bisa Banyak)</span>
          </label>
          <input
            id="compressor-file-input"
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesSelected}
            className="sr-only"
          />

          {sourceFiles.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Hapus Semua ({sourceFiles.length})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="compressor-format"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Format Keluaran
            </label>
            <select
              id="compressor-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as OutputMime)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="image/webp">WebP (Paling Hemat)</option>
              <option value="image/jpeg">JPEG (.jpg)</option>
              <option value="image/png">PNG (Lossless)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="compressor-max-width"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Lebar Maksimum
            </label>
            <select
              id="compressor-max-width"
              value={maxWidth}
              onChange={(e) => setMaxWidth(Number(e.target.value))}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value={0}>Pertahankan Ukuran Asli</option>
              <option value={1920}>Maks 1920 px (Full HD)</option>
              <option value={1280}>Maks 1280 px (HD)</option>
              <option value={800}>Maks 800 px (Ringan)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="compressor-quality"
              className="mb-1.5 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Kualitas</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {format === 'image/png' ? 'Lossless' : `${qualityPct}%`}
              </span>
            </label>
            <input
              id="compressor-quality"
              type="range"
              min={10}
              max={100}
              step={5}
              disabled={format === 'image/png'}
              value={qualityPct}
              onChange={(e) => setQualityPct(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)] disabled:opacity-50"
            />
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
      </SpotlightCard>

      {isProcessing ? (
        <SpotlightCard className="p-6 text-center text-sm font-semibold text-[var(--text-secondary)]">
          Sedang mengompres gambar di browser...
        </SpotlightCard>
      ) : results.length === 0 ? (
        <SpotlightCard className="p-6 text-center text-sm text-[var(--text-secondary)]">
          Belum ada gambar dipilih. Semua kompresi dilakukan secara lokal di perangkat Anda.
        </SpotlightCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {results.map((item) => {
            const diffPct =
              item.originalBytes > 0
                ? Math.round(((item.originalBytes - item.outputBytes) / item.originalBytes) * 100)
                : 0;
            const saved = diffPct >= 0;

            return (
              <SpotlightCard key={item.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <img
                    src={item.previewUrl}
                    alt={`Pratinjau ${item.outputFilename}`}
                    width={64}
                    height={64}
                    className="h-16 w-16 shrink-0 rounded-xl border border-[var(--border-soft)] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {item.outputFilename}
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-xs text-[var(--text-secondary)]">
                      {item.origWidth}x{item.origHeight} px {'->'} {item.outWidth}x{item.outHeight} px
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular text-[var(--text-secondary)]">
                        {formatFilesize(item.originalBytes)} {'->'}{' '}
                        <strong className="text-[var(--text-primary)]">
                          {formatFilesize(item.outputBytes)}
                        </strong>
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-bold ${
                          saved
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                            : 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]'
                        }`}
                      >
                        {saved ? `Hemat ${diffPct}%` : `+${Math.abs(diffPct)}%`}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => triggerBlobDownload(item.outputBlob, item.outputFilename)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Unduh Hasil</span>
                </button>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
