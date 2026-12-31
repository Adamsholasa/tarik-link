import { useEffect, useRef, useState } from 'react';
import { Download, Lock, Unlock } from 'lucide-react';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

type OutputMime = 'image/png' | 'image/jpeg' | 'image/webp';
type FitStrategy = 'cover' | 'stretch';

interface ResizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

const PRESETS: ReadonlyArray<ResizePreset> = [
  { id: 'ig-post', label: 'IG Post 1080x1080', width: 1080, height: 1080 },
  { id: 'ig-story', label: 'IG Story 1080x1920', width: 1080, height: 1920 },
  { id: 'yt-thumb', label: 'YT Thumb 1280x720', width: 1280, height: 720 },
  { id: 'pas-3x4', label: 'Pas Foto 3x4', width: 354, height: 472 },
  { id: 'pas-4x6', label: 'Pas Foto 4x6', width: 472, height: 709 },
];

export default function ImageResizerTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [origDims, setOrigDims] = useState<{ w: number; h: number } | null>(null);
  const [targetW, setTargetW] = useState<number>(1080);
  const [targetH, setTargetH] = useState<number>(1080);
  const [lockRatio, setLockRatio] = useState(true);
  const [percentScale, setPercentScale] = useState(100);
  const [fitStrategy, setFitStrategy] = useState<FitStrategy>('cover');
  const [format, setFormat] = useState<OutputMime>('image/webp');
  const [qualityPct, setQualityPct] = useState(88);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const sourceObjUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourceObjUrlRef.current) URL.revokeObjectURL(sourceObjUrlRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    const img = loadedImgRef.current;
    if (!img || !origDims || targetW < 1 || targetH < 1) {
      return;
    }

    const safeW = Math.min(4096, Math.max(1, Math.round(targetW)));
    const safeH = Math.min(4096, Math.max(1, Math.round(targetH)));

    let cancelled = false;
    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, safeW, safeH);
    }

    if (fitStrategy === 'cover') {
      const scale = Math.max(safeW / origDims.w, safeH / origDims.h);
      const drawW = origDims.w * scale;
      const drawH = origDims.h * scale;
      const dx = (safeW - drawW) / 2;
      const dy = (safeH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    } else {
      ctx.drawImage(img, 0, 0, safeW, safeH);
    }

    canvas.toBlob(
      (blob) => {
        if (cancelled || !blob) return;
        const url = URL.createObjectURL(blob);
        setOutputBlob(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      },
      format,
      format === 'image/png' ? undefined : qualityPct / 100,
    );

    return () => {
      cancelled = true;
    };
  }, [fitStrategy, format, origDims, qualityPct, targetH, targetW]);

  const handleFilesSelected = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setLoadError(null);
    if (!file.type.startsWith('image/')) {
      setLoadError('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (sourceObjUrlRef.current) URL.revokeObjectURL(sourceObjUrlRef.current);
      sourceObjUrlRef.current = objUrl;
      loadedImgRef.current = img;
      setSourceFile(file);
      setOrigDims({ w: img.naturalWidth, h: img.naturalHeight });
      setTargetW(img.naturalWidth);
      setTargetH(img.naturalHeight);
      setPercentScale(100);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setLoadError('Gagal memuat file gambar di browser.');
    };
    img.src = objUrl;
  };

  const handleWidthChange = (raw: string) => {
    const parsed = Math.max(1, Math.min(4096, Number.parseInt(raw, 10) || 1));
    setTargetW(parsed);
    if (lockRatio && origDims && origDims.w > 0) {
      setTargetH(Math.max(1, Math.round((parsed * origDims.h) / origDims.w)));
      setPercentScale(Math.max(1, Math.round((parsed / origDims.w) * 100)));
    }
  };

  const handleHeightChange = (raw: string) => {
    const parsed = Math.max(1, Math.min(4096, Number.parseInt(raw, 10) || 1));
    setTargetH(parsed);
    if (lockRatio && origDims && origDims.h > 0) {
      setTargetW(Math.max(1, Math.round((parsed * origDims.w) / origDims.h)));
      setPercentScale(Math.max(1, Math.round((parsed / origDims.h) * 100)));
    }
  };

  const handlePercentChange = (pct: number) => {
    setPercentScale(pct);
    if (!origDims) return;
    setTargetW(Math.max(1, Math.round((origDims.w * pct) / 100)));
    setTargetH(Math.max(1, Math.round((origDims.h * pct) / 100)));
  };

  const handleApplyPreset = (preset: ResizePreset) => {
    setTargetW(preset.width);
    setTargetH(preset.height);
    if (origDims && origDims.w > 0) {
      setPercentScale(Math.round((preset.width / origDims.w) * 100));
    }
  };

  const handleDownload = () => {
    if (!outputBlob || !sourceFile) return;
    const ext = format === 'image/png' ? 'png' : format === 'image/jpeg' ? 'jpg' : 'webp';
    const stem = sourceFile.name.replace(/\.[^.]+$/, '') || 'gambar';
    triggerBlobDownload(outputBlob, `${stem}-${targetW}x${targetH}.${ext}`);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <FileDropzone
            id="resizer-file-input"
            accept="image/*"
            label={sourceFile ? `Ganti Gambar (${sourceFile.name})` : 'Unggah Gambar Lokal'}
            hint="Mendukung JPG, PNG, WebP (diproses lokal)"
            onFilesSelected={handleFilesSelected}
          />

          {loadError && (
            <p role="alert" className="text-xs font-semibold text-[var(--status-err-fg)]">
              {loadError}
            </p>
          )}

          {sourceFile && origDims && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">Dimensi Asli</span>
              <span className="font-mono-tabular text-[var(--text-secondary)]">
                {origDims.w} x {origDims.h} px · {formatFilesize(sourceFile.size)}
              </span>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Dimensi Target (px)
              </span>
              <button
                type="button"
                aria-pressed={lockRatio}
                onClick={() => setLockRatio((prev) => !prev)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  lockRatio
                    ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                }`}
              >
                {lockRatio ? (
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{lockRatio ? 'Rasio Terkunci' : 'Rasio Bebas'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="resizer-width"
                  className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Lebar (px)
                </label>
                <input
                  id="resizer-width"
                  type="number"
                  min={1}
                  max={4096}
                  value={targetW}
                  onChange={(e) => handleWidthChange(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="resizer-height"
                  className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Tinggi (px)
                </label>
                <input
                  id="resizer-height"
                  type="number"
                  min={1}
                  max={4096}
                  value={targetH}
                  onChange={(e) => handleHeightChange(e.target.value)}
                  className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="resizer-percent"
              className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Skala Persentase</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {percentScale}%
              </span>
            </label>
            <input
              id="resizer-percent"
              type="range"
              min={25}
              max={200}
              step={5}
              value={Math.min(200, Math.max(25, percentScale))}
              onChange={(e) => handlePercentChange(Number(e.target.value))}
              className="h-2.5 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <span className="mb-2 block text-sm font-semibold text-[var(--text-primary)]">
              Preset Media Sosial & Pas Foto
            </span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const active = targetW === preset.width && targetH === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="resizer-fit"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Mode Proporsi
              </label>
              <select
                id="resizer-fit"
                value={fitStrategy}
                onChange={(e) => setFitStrategy(e.target.value as FitStrategy)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
              >
                <option value="cover">Crop Tengah (Anti-Gepeng)</option>
                <option value="stretch">Regangkan Penuh</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="resizer-format"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Format Ekspor
              </label>
              <select
                id="resizer-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as OutputMime)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
              >
                <option value="image/webp">WebP</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="resizer-quality"
              className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Kualitas Ekspor</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {format === 'image/png' ? 'Lossless' : `${qualityPct}%`}
              </span>
            </label>
            <input
              id="resizer-quality"
              type="range"
              min={15}
              max={100}
              disabled={format === 'image/png'}
              value={qualityPct}
              onChange={(e) => setQualityPct(Number(e.target.value))}
              className="h-2.5 w-full accent-[var(--accent)] disabled:opacity-45"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={!outputBlob}
          onClick={handleDownload}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Unduh Gambar ({targetW}x{targetH})</span>
        </button>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">Pratinjau Hasil Resize</h3>
          {outputBlob && (
            <span className="font-mono-tabular rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
              {targetW} x {targetH} px · {formatFilesize(outputBlob.size)}
            </span>
          )}
        </div>

        {previewUrl ? (
          <div className="flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <img
              src={previewUrl}
              alt="Pratinjau hasil resize"
              className="max-h-[420px] max-w-full rounded-lg object-contain"
            />
          </div>
        ) : (
          <div className="flex flex-1 min-h-[260px] items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Unggah gambar untuk melihat pratinjau dimensi baru dan estimasi ukuran file.
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
