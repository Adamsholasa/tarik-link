import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { triggerDataUrlDownload } from '../utils/browserHelpers';

type CropRatio = 'original' | '1:1' | '4:5' | '9:16' | '16:9';
type WatermarkPos = 'bottom-right' | 'center' | 'tiled';
type WatermarkTone = 'light' | 'dark';

const RATIO_OPTIONS: ReadonlyArray<{ id: CropRatio; label: string; ratio: number | null }> = [
  { id: 'original', label: 'Asli', ratio: null },
  { id: '1:1', label: '1:1 (Persegi)', ratio: 1 },
  { id: '4:5', label: '4:5 (Feed IG)', ratio: 4 / 5 },
  { id: '9:16', label: '9:16 (Story)', ratio: 9 / 16 },
  { id: '16:9', label: '16:9 (Layar)', ratio: 16 / 9 },
];

const MAX_OUTPUT_EDGE = 2400;

export default function PhotoWatermarkTool() {
  const [imageReady, setImageReady] = useState(false);
  const [fileName, setFileName] = useState('foto-watermark');
  const [cropRatio, setCropRatio] = useState<CropRatio>('original');
  const [watermarkText, setWatermarkText] = useState('© tarik-link');
  const [position, setPosition] = useState<WatermarkPos>('bottom-right');
  const [tone, setTone] = useState<WatermarkTone>('light');
  const [opacityPct, setOpacityPct] = useState(65);
  const [fontSizePct, setFontSizePct] = useState(42);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!imageReady || !img || !canvas) {
      return;
    }

    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    const targetRatio = RATIO_OPTIONS.find((r) => r.id === cropRatio)?.ratio ?? null;

    let cropX = 0;
    let cropY = 0;
    let cropW = srcW;
    let cropH = srcH;

    if (targetRatio) {
      const currentRatio = srcW / srcH;
      if (currentRatio > targetRatio) {
        cropW = Math.max(1, Math.round(srcH * targetRatio));
        cropX = Math.round((srcW - cropW) / 2);
      } else if (currentRatio < targetRatio) {
        cropH = Math.max(1, Math.round(srcW / targetRatio));
        cropY = Math.round((srcH - cropH) / 2);
      }
    }

    let outW = cropW;
    let outH = cropH;
    if (outW > MAX_OUTPUT_EDGE || outH > MAX_OUTPUT_EDGE) {
      const scale = Math.min(MAX_OUTPUT_EDGE / outW, MAX_OUTPUT_EDGE / outH);
      outW = Math.max(1, Math.round(outW * scale));
      outH = Math.max(1, Math.round(outH * scale));
    }

    canvas.width = outW;
    canvas.height = outH;
    setOutputDims({ w: outW, h: outH });

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    const text = watermarkText.trim();
    if (!text) {
      return;
    }

    ctx.save();
    const minEdge = Math.min(outW, outH);
    const px = Math.max(14, Math.round((fontSizePct / 100) * minEdge * 0.14));
    ctx.font = `700 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.globalAlpha = Math.min(1, Math.max(0.1, opacityPct / 100));
    ctx.fillStyle = tone === 'light' ? '#FFFFFF' : '#181715';
    ctx.shadowColor = tone === 'light' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.45)';
    ctx.shadowBlur = 4;

    if (position === 'tiled') {
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const stepX = Math.max(px * 4, ctx.measureText(text).width + px * 1.6);
      const stepY = px * 3.2;
      const bound = Math.hypot(outW, outH);
      for (let y = -bound; y <= bound; y += stepY) {
        for (let x = -bound; x <= bound; x += stepX) {
          ctx.fillText(text, x, y);
        }
      }
    } else if (position === 'center') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, outW / 2, outH / 2, outW * 0.9);
    } else {
      const margin = Math.max(16, Math.round(minEdge * 0.04));
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(text, outW - margin, outH - margin, outW * 0.85);
    }

    ctx.restore();
  }, [cropRatio, fontSizePct, imageReady, opacityPct, position, tone, watermarkText]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setLoadError(null);
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      setLoadError('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = nextUrl;
      imgRef.current = img;
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'foto-watermark');
      setImageReady(true);
    };
    img.onerror = () => {
      URL.revokeObjectURL(nextUrl);
      setLoadError('Gagal memuat gambar ini di browser.');
    };
    img.src = nextUrl;
  };

  const handleDownload = (format: 'png' | 'jpeg') => {
    const canvas = canvasRef.current;
    if (!canvas || !imageReady) {
      return;
    }
    if (format === 'png') {
      triggerDataUrlDownload(canvas.toDataURL('image/png'), `${fileName}-wm.png`);
    } else {
      triggerDataUrlDownload(canvas.toDataURL('image/jpeg', 0.92), `${fileName}-wm.jpg`);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-5">
        <div>
          <label
            htmlFor="wm-file-input"
            className="flex min-h-[50px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{imageReady ? 'Ganti Foto' : 'Unggah Foto Lokal'}</span>
          </label>
          <input
            id="wm-file-input"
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

        <div>
          <label
            htmlFor="wm-crop-ratio"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Rasio Crop Foto
          </label>
          <select
            id="wm-crop-ratio"
            value={cropRatio}
            onChange={(e) => setCropRatio(e.target.value as CropRatio)}
            className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
          >
            {RATIO_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="wm-text-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Teks Watermark
          </label>
          <input
            id="wm-text-input"
            type="text"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            placeholder="Kosongkan jika hanya ingin crop"
            className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="wm-position"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Posisi Teks
            </label>
            <select
              id="wm-position"
              value={position}
              onChange={(e) => setPosition(e.target.value as WatermarkPos)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="bottom-right">Pojok Kanan Bawah</option>
              <option value="center">Tengah Gambar</option>
              <option value="tiled">Pola Diagonal Berulang</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="wm-tone"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Warna Teks
            </label>
            <select
              id="wm-tone"
              value={tone}
              onChange={(e) => setTone(e.target.value as WatermarkTone)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="light">Putih Terang</option>
              <option value="dark">Hitam Gelap</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="wm-opacity"
              className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Opasitas</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {opacityPct}%
              </span>
            </label>
            <input
              id="wm-opacity"
              type="range"
              min={10}
              max={100}
              value={opacityPct}
              onChange={(e) => setOpacityPct(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="wm-fontsize"
              className="flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Ukuran Teks</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {fontSizePct}%
              </span>
            </label>
            <input
              id="wm-fontsize"
              type="range"
              min={20}
              max={100}
              value={fontSizePct}
              onChange={(e) => setFontSizePct(Number(e.target.value))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="space-y-4 p-4 sm:p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">Pratinjau Hasil</p>
          {outputDims && (
            <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
              {outputDims.w} x {outputDims.h} px
            </span>
          )}
        </div>

        {!imageReady && (
          <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Unggah foto untuk memotong rasio dan menambahkan watermark langsung di browser.
          </div>
        )}

        <div className={imageReady ? 'overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-2' : 'hidden'}>
          <canvas
            ref={canvasRef}
            aria-label="Pratinjau foto dengan crop dan watermark"
            className="mx-auto block max-h-[380px] max-w-full rounded-lg object-contain"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={!imageReady}
            onClick={() => handleDownload('png')}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh PNG</span>
          </button>

          <button
            type="button"
            disabled={!imageReady}
            onClick={() => handleDownload('jpeg')}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh JPEG (92%)</span>
          </button>
        </div>
      </SpotlightCard>
    </div>
  );
}
