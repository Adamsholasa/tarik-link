import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { triggerDataUrlDownload } from '../utils/browserHelpers';

const MAX_CANVAS_EDGE = 3200;

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

function applySharpenConvolution(imageData: ImageData, strengthPct: number): void {
  if (strengthPct <= 0) {
    return;
  }
  const amount = (strengthPct / 100) * 0.9;
  const { width, height, data } = imageData;
  const source = new Uint8ClampedArray(data);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = (y * width + x) * 4;
      const up = ((y - 1) * width + x) * 4;
      const down = ((y + 1) * width + x) * 4;
      const left = (y * width + (x - 1)) * 4;
      const right = (y * width + (x + 1)) * 4;

      for (let c = 0; c < 3; c += 1) {
        const blurred =
          (source[up + c] + source[down + c] + source[left + c] + source[right + c]) * 0.25;
        const detail = source[idx + c] - blurred;
        data[idx + c] = clampByte(source[idx + c] + detail * amount * 1.8);
      }
    }
  }
}

export default function PhotoEnhancerTool() {
  const [originalSrc, setOriginalSrc] = useState<string | null>(null);
  const [enhancedSrc, setEnhancedSrc] = useState<string | null>(null);
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number } | null>(null);
  const [fileName, setFileName] = useState<string>('foto-hd');

  const [sharpen, setSharpen] = useState(35);
  const [contrast, setContrast] = useState(14);
  const [brightness, setBrightness] = useState(5);
  const [upscale2x, setUpscale2x] = useState(true);
  const [splitPct, setSplitPct] = useState(50);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    return () => {
      if (originalSrc) {
        URL.revokeObjectURL(originalSrc);
      }
    };
  }, [originalSrc]);

  useEffect(() => {
    const img = loadedImgRef.current;
    if (!img || !sourceDims) {
      return;
    }

    const scale = upscale2x ? 2 : 1;
    let targetW = Math.round(sourceDims.w * scale);
    let targetH = Math.round(sourceDims.h * scale);

    if (targetW > MAX_CANVAS_EDGE || targetH > MAX_CANVAS_EDGE) {
      const ratio = Math.min(MAX_CANVAS_EDGE / targetW, MAX_CANVAS_EDGE / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = `contrast(${100 + contrast}%) brightness(${100 + brightness}%) saturate(108%)`;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    ctx.filter = 'none';

    if (sharpen > 0) {
      const frame = ctx.getImageData(0, 0, targetW, targetH);
      applySharpenConvolution(frame, sharpen);
      ctx.putImageData(frame, 0, 0);
    }

    setOutputDims({ w: targetW, h: targetH });
    setEnhancedSrc(canvas.toDataURL('image/png'));
  }, [brightness, contrast, originalSrc, sharpen, sourceDims, upscale2x]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setLoadError(null);
    if (!file.type.startsWith('image/')) {
      setLoadError('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadedImgRef.current = img;
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'foto-hd');
      setSourceDims({ w: img.naturalWidth, h: img.naturalHeight });
      setOriginalSrc((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return objectUrl;
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setLoadError('Gagal memuat file gambar ini di browser.');
    };
    img.src = objectUrl;
  };

  const handleDownload = (format: 'png' | 'jpeg') => {
    const img = loadedImgRef.current;
    if (!img || !outputDims) {
      return;
    }
    if (format === 'png' && enhancedSrc) {
      triggerDataUrlDownload(enhancedSrc, `${fileName}-enhanced.png`);
      return;
    }
    if (!enhancedSrc) {
      return;
    }
    const exportImg = new Image();
    exportImg.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = outputDims.w;
      canvas.height = outputDims.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(exportImg, 0, 0);
      triggerDataUrlDownload(canvas.toDataURL('image/jpeg', 0.92), `${fileName}-enhanced.jpg`);
    };
    exportImg.src = enhancedSrc;
  };

  const handleReset = () => {
    setSharpen(35);
    setContrast(14);
    setBrightness(5);
    setUpscale2x(true);
    setSplitPct(50);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-5">
        <div>
          <label
            htmlFor="enhancer-file-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Unggah Foto Lokal
          </label>
          <label
            htmlFor="enhancer-file-input"
            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Pilih Gambar (JPG, PNG, WebP)</span>
          </label>
          <input
            id="enhancer-file-input"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />
          {loadError && (
            <p role="alert" className="mt-2 text-xs font-semibold text-[var(--status-err-fg)]">
              {loadError}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="enhancer-sharpen"
              className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Ketajaman (Sharpen)</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {sharpen}%
              </span>
            </label>
            <input
              id="enhancer-sharpen"
              type="range"
              min={0}
              max={100}
              value={sharpen}
              onChange={(e) => setSharpen(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="enhancer-contrast"
              className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Kontras</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {contrast > 0 ? `+${contrast}` : contrast}%
              </span>
            </label>
            <input
              id="enhancer-contrast"
              type="range"
              min={-40}
              max={60}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="enhancer-brightness"
              className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Kecerahan</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {brightness > 0 ? `+${brightness}` : brightness}%
              </span>
            </label>
            <input
              id="enhancer-brightness"
              type="range"
              min={-40}
              max={50}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={upscale2x}
            onClick={() => setUpscale2x((prev) => !prev)}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
              upscale2x
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
            }`}
          >
            Upscale 2x HD: {upscale2x ? 'Aktif' : '1x Asli'}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {sourceDims && outputDims && (
          <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
            Resolusi asli {sourceDims.w}x{sourceDims.h} px menjadi {outputDims.w}x{outputDims.h} px
          </p>
        )}
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            Perbandingan Sebelum & Sesudah
          </p>
          {enhancedSrc && (
            <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
              Pemisah: {splitPct}%
            </span>
          )}
        </div>

        {!originalSrc || !enhancedSrc ? (
          <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Unggah foto dari perangkat Anda untuk membandingkan hasil sebelum dan sesudah. Pemrosesan 100% di browser.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative mx-auto overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)]">
              <img
                src={enhancedSrc}
                alt="Hasil foto sesudah ditingkatkan"
                width={outputDims?.w}
                height={outputDims?.h}
                className="block max-h-[380px] w-full object-contain select-none"
              />
              <div
                aria-hidden="true"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                className="pointer-events-none absolute inset-0"
              >
                <img
                  src={originalSrc}
                  alt=""
                  width={sourceDims?.w}
                  height={sourceDims?.h}
                  className="block h-full w-full object-contain select-none"
                />
              </div>

              <div
                aria-hidden="true"
                style={{ left: `${splitPct}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[var(--accent)]"
              />

              <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white">
                Sebelum
              </span>
              <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white">
                Sesudah
              </span>
            </div>

            <div>
              <label
                htmlFor="enhancer-compare-slider"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Geser pemisah Before / After
              </label>
              <input
                id="enhancer-compare-slider"
                type="range"
                min={0}
                max={100}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="h-11 w-full accent-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleDownload('png')}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh PNG</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('jpeg')}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh JPG (92%)</span>
              </button>
            </div>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
