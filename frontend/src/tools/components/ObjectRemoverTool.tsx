import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Download, Eraser, Eye, Loader2, RotateCcw, Sparkles, Undo2 } from 'lucide-react';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

const MAX_PROCESS_EDGE = 1600;

interface WorkerResponse {
  type: 'progress' | 'done';
  percent?: number;
  width?: number;
  height?: number;
  imageBuffer?: ArrayBuffer;
}

export default function ObjectRemoverTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [brushSize, setBrushSize] = useState(28);
  const [hasMaskStrokes, setHasMaskStrokes] = useState(false);
  const [undoDepth, setUndoDepth] = useState(0);
  const [hasProcessed, setHasProcessed] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cursorPreview, setCursorPreview] = useState<{ x: number; y: number } | null>(null);

  const imgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const origImageDataRef = useRef<ImageData | null>(null);
  const currentImageDataRef = useRef<ImageData | null>(null);
  const strokeHistoryRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const syncCanvasesToState = useCallback((imgData: ImageData, clearMask = false) => {
    const imgCanvas = imgCanvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!imgCanvas || !maskCanvas) return;

    imgCanvas.width = imgData.width;
    imgCanvas.height = imgData.height;
    const imgCtx = imgCanvas.getContext('2d', { willReadFrequently: true });
    if (imgCtx) {
      imgCtx.putImageData(imgData, 0, 0);
    }

    if (clearMask || maskCanvas.width !== imgData.width || maskCanvas.height !== imgData.height) {
      maskCanvas.width = imgData.width;
      maskCanvas.height = imgData.height;
      const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
      maskCtx?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      strokeHistoryRef.current = [];
      setUndoDepth(0);
      setHasMaskStrokes(false);
    }
  }, []);

  const handleFilesSelected = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_PROCESS_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const temp = document.createElement('canvas');
      temp.width = w;
      temp.height = h;
      const tCtx = temp.getContext('2d', { willReadFrequently: true });
      if (!tCtx) {
        URL.revokeObjectURL(url);
        return;
      }
      tCtx.drawImage(img, 0, 0, w, h);
      const data = tCtx.getImageData(0, 0, w, h);
      URL.revokeObjectURL(url);

      origImageDataRef.current = new ImageData(new Uint8ClampedArray(data.data), w, h);
      currentImageDataRef.current = data;
      setSourceFile(file);
      setDims({ w, h });
      setHasProcessed(false);
      setShowOriginal(false);
      window.requestAnimationFrame(() => syncCanvasesToState(data, true));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErrorMsg('Gagal membaca file gambar.');
    };
    img.src = url;
  };

  const toCanvasCoords = (event: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const drawMaskSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Scale brush proportionally so visual radius matches canvas pixels cleanly
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / Math.max(1, rect.width);
    const radiusPx = Math.max(4, brushSize * ratio);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 128, 107, 0.55)';
    ctx.fillStyle = 'rgba(255, 128, 107, 0.55)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radiusPx;

    if (from.x === to.x && from.y === to.y) {
      ctx.beginPath();
      ctx.arc(to.x, to.y, radiusPx / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.restore();
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!maskCanvasRef.current || showOriginal || isProcessing) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    const ctx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const snapshot = ctx.getImageData(
        0,
        0,
        maskCanvasRef.current.width,
        maskCanvasRef.current.height,
      );
      strokeHistoryRef.current = [...strokeHistoryRef.current.slice(-14), snapshot];
      setUndoDepth(strokeHistoryRef.current.length);
    }

    const pt = toCanvasCoords(event);
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    drawMaskSegment(pt, pt);
    setHasMaskStrokes(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'mouse' && maskCanvasRef.current) {
      const rect = maskCanvasRef.current.getBoundingClientRect();
      setCursorPreview({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    }
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const pt = toCanvasCoords(event);
    drawMaskSegment(lastPointRef.current, pt);
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndoStroke = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || strokeHistoryRef.current.length === 0) return;
    const prev = strokeHistoryRef.current.pop();
    setUndoDepth(strokeHistoryRef.current.length);
    if (prev) {
      const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
      ctx?.putImageData(prev, 0, 0);
      const anyLeft = prev.data.some((val, idx) => idx % 4 === 3 && val > 10);
      setHasMaskStrokes(anyLeft);
    }
  };

  const handleClearMask = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    ctx?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    strokeHistoryRef.current = [];
    setUndoDepth(0);
    setHasMaskStrokes(false);
  };

  const handleResetImage = () => {
    if (!origImageDataRef.current) return;
    const copy = new ImageData(
      new Uint8ClampedArray(origImageDataRef.current.data),
      origImageDataRef.current.width,
      origImageDataRef.current.height,
    );
    currentImageDataRef.current = copy;
    setHasProcessed(false);
    setShowOriginal(false);
    syncCanvasesToState(copy, true);
  };

  const handleToggleOriginal = (next: boolean) => {
    setShowOriginal(next);
    const imgCanvas = imgCanvasRef.current;
    const targetData = next ? origImageDataRef.current : currentImageDataRef.current;
    if (!imgCanvas || !targetData) return;
    const ctx = imgCanvas.getContext('2d');
    ctx?.putImageData(targetData, 0, 0);
  };

  const handleRemoveObject = () => {
    const imgData = currentImageDataRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!imgData || !maskCanvas || isProcessing) return;

    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!maskCtx) return;
    const maskRgba = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;

    const total = imgData.width * imgData.height;
    const binMask = new Uint8Array(total);
    let maskedCount = 0;
    for (let i = 0; i < total; i += 1) {
      if (maskRgba[i * 4 + 3] > 20) {
        binMask[i] = 1;
        maskedCount += 1;
      }
    }

    if (maskedCount === 0) {
      setErrorMsg('Coret terlebih dahulu objek yang ingin dihapus di atas gambar.');
      return;
    }

    setErrorMsg(null);
    setIsProcessing(true);
    setProgressPct(5);
    setShowOriginal(false);

    if (workerRef.current) {
      workerRef.current.terminate();
    }
    const worker = new Worker(new URL('../utils/inpaintWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    const copyRgba = new Uint8ClampedArray(imgData.data);
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const payload = event.data;
      if (payload.type === 'progress') {
        setProgressPct(payload.percent ?? 15);
        return;
      }
      if (payload.type === 'done' && payload.imageBuffer && payload.width && payload.height) {
        const nextImgData = new ImageData(
          new Uint8ClampedArray(payload.imageBuffer),
          payload.width,
          payload.height,
        );
        currentImageDataRef.current = nextImgData;
        setHasProcessed(true);
        syncCanvasesToState(nextImgData, true);
        setProgressPct(100);
        setIsProcessing(false);
        worker.terminate();
        workerRef.current = null;
      }
    };
    worker.onerror = () => {
      setIsProcessing(false);
      setErrorMsg('Gagal memproses penghapusan objek di browser.');
      worker.terminate();
      workerRef.current = null;
    };

    worker.postMessage(
      {
        width: imgData.width,
        height: imgData.height,
        imageBuffer: copyRgba.buffer,
        maskBuffer: binMask.buffer,
      },
      [copyRgba.buffer, binMask.buffer],
    );
  };

  const handleDownload = (format: 'png' | 'jpeg') => {
    const imgData = currentImageDataRef.current;
    if (!imgData || !sourceFile) return;

    const out = document.createElement('canvas');
    out.width = imgData.width;
    out.height = imgData.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(imgData, 0, 0);

    const stem = sourceFile.name.replace(/\.[^.]+$/, '') || 'objek-dihapus';
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const ext = format === 'png' ? 'png' : 'jpg';
    out.toBlob(
      (blob) => {
        if (blob) triggerBlobDownload(blob, `${stem}-bersih.${ext}`);
      },
      mime,
      format === 'png' ? undefined : 0.92,
    );
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-4">
        <div className="space-y-4">
          <FileDropzone
            id="eraser-file-input"
            accept="image/*"
            label={sourceFile ? `Ganti Foto (${sourceFile.name})` : 'Unggah Foto Lokal'}
            hint="Maks 1600px untuk pemrosesan instan di browser"
            onFilesSelected={handleFilesSelected}
          />

          {sourceFile && dims && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
              <span className="truncate font-semibold text-[var(--text-primary)]">{sourceFile.name}</span>
              <span className="font-mono-tabular shrink-0 text-[var(--text-secondary)]">
                {dims.w} x {dims.h} · {formatFilesize(sourceFile.size)}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="eraser-brush-size"
              className="mb-1.5 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
            >
              <span>Ukuran Kuas</span>
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {brushSize} px
              </span>
            </label>
            <input
              id="eraser-brush-size"
              type="range"
              min={8}
              max={80}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="h-2.5 w-full accent-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={undoDepth === 0 || isProcessing}
              onClick={handleUndoStroke}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Undo Coretan</span>
            </button>

            <button
              type="button"
              disabled={!hasMaskStrokes || isProcessing}
              onClick={handleClearMask}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bersihkan Mask</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!hasProcessed || isProcessing}
              aria-pressed={showOriginal}
              onClick={() => handleToggleOriginal(!showOriginal)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-45 ${
                showOriginal
                  ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showOriginal ? 'Tampil Asli' : 'Bandingkan Asli'}</span>
            </button>

            <button
              type="button"
              disabled={!hasProcessed || isProcessing}
              onClick={handleResetImage}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Gambar</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-xs font-semibold text-[var(--status-err-fg)]"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            disabled={!sourceFile || !hasMaskStrokes || isProcessing}
            onClick={handleRemoveObject}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span className="font-mono-tabular">Menghapus ({progressPct}%)...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Hapus Objek</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!sourceFile || isProcessing}
              onClick={() => handleDownload('png')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh PNG</span>
            </button>

            <button
              type="button"
              disabled={!sourceFile || isProcessing}
              onClick={() => handleDownload('jpeg')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh JPEG</span>
            </button>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Kanvas Kuas Magic Eraser
          </h3>
          <span className="text-xs text-[var(--text-secondary)]">
            Coret objek yang ingin dihapus, lalu tekan Hapus Objek
          </span>
        </div>

        {!sourceFile ? (
          <div className="flex min-h-[300px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Unggah foto untuk mulai menandai objek, noda, atau teks yang ingin dihilangkan.
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <div className="relative inline-block max-w-full">
              <canvas
                ref={imgCanvasRef}
                className="block max-h-[460px] max-w-full rounded-lg object-contain"
              />
              <canvas
                ref={maskCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={() => setCursorPreview(null)}
                style={{ touchAction: 'none' }}
                className={`absolute inset-0 h-full w-full rounded-lg ${
                  showOriginal ? 'pointer-events-none opacity-0' : 'cursor-crosshair'
                }`}
              />
              {cursorPreview && !showOriginal && !isProcessing && (
                <span
                  aria-hidden="true"
                  style={{
                    left: cursorPreview.x,
                    top: cursorPreview.y,
                    width: brushSize,
                    height: brushSize,
                  }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#FF806B] bg-[#FF806B]/20"
                />
              )}
            </div>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
