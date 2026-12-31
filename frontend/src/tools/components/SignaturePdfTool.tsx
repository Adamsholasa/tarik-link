import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Download, Eraser, Loader2, PenLine, Undo2 } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SigSourceMode = 'draw' | 'upload';
type InkColor = '#171827' | '#1D4ED8';
type PositionPreset = 'bottom-right' | 'bottom-left' | 'bottom-center';

const DRAW_W = 640;
const DRAW_H = 260;

function trimCanvasAndExportPng(srcCanvas: HTMLCanvasElement): Promise<Blob | null> {
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return Promise.resolve(null);
  const { width, height } = srcCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return Promise.resolve(null);
  }

  const pad = 12;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const trimmed = document.createElement('canvas');
  trimmed.width = sw;
  trimmed.height = sh;
  const tCtx = trimmed.getContext('2d');
  if (!tCtx) return Promise.resolve(null);
  tCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  return new Promise((resolve) => {
    trimmed.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function buildCutoutFromSignaturePhoto(img: HTMLImageElement, thresholdPct: number): HTMLCanvasElement {
  const maxEdge = 1000;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Luminance cutoff: higher threshold removes darker off-white shadows cleanly
  const bgLumaFloor = 245 - thresholdPct * 1.45;
  const softRange = 36;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    // Paper background tends to be bright and low-chroma
    if (luma >= bgLumaFloor && chroma < 42) {
      data[i + 3] = 0;
    } else if (luma > bgLumaFloor - softRange && chroma < 55) {
      const alpha = Math.max(0, Math.min(1, (bgLumaFloor - luma) / softRange));
      data[i + 3] = Math.round((data[i + 3] / 255) * alpha * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export default function SignaturePdfTool() {
  const [sourceMode, setSourceMode] = useState<SigSourceMode>('draw');
  const [inkColor, setInkColor] = useState<InkColor>('#171827');
  const [penSize, setPenSize] = useState(4);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [undoCount, setUndoCount] = useState(0);

  // Uploaded photo signature
  const [photoThreshold, setPhotoThreshold] = useState(48);
  const [photoCutoutUrl, setPhotoCutoutUrl] = useState<string | null>(null);
  const [hasPhotoSig, setHasPhotoSig] = useState(false);

  // Optional PDF stamping state
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [selectedPage, setSelectedPage] = useState(1);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPageAspect, setPdfPageAspect] = useState(0.707); // ~A4 width/height
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);

  // Signature overlay position & scale (% of page dimensions)
  const [posPreset, setPosPreset] = useState<PositionPreset>('bottom-right');
  const [posX, setPosX] = useState(76);
  const [posY, setPosY] = useState(84);
  const [sigScalePct, setSigScalePct] = useState(24);
  const [sigOverlayUrl, setSigOverlayUrl] = useState<string | null>(null);
  const [sigAspect, setSigAspect] = useState(2.4);

  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const photoCutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoCutoutUrlRef = useRef<string | null>(null);
  const sigOverlayUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (photoCutoutUrlRef.current) URL.revokeObjectURL(photoCutoutUrlRef.current);
      if (sigOverlayUrlRef.current) URL.revokeObjectURL(sigOverlayUrlRef.current);
    };
  }, []);

  const refreshActiveOverlay = useCallback(async () => {
    const activeCanvas = sourceMode === 'draw' ? drawCanvasRef.current : photoCutoutCanvasRef.current;
    if (!activeCanvas) return;
    const blob = await trimCanvasAndExportPng(activeCanvas);
    if (!blob) {
      setSigOverlayUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    const probe = new Image();
    probe.onload = () => {
      setSigAspect(probe.naturalWidth / Math.max(1, probe.naturalHeight));
      if (sigOverlayUrlRef.current) URL.revokeObjectURL(sigOverlayUrlRef.current);
      sigOverlayUrlRef.current = url;
      setSigOverlayUrl(url);
    };
    probe.src = url;
  }, [sourceMode]);

  useEffect(() => {
    if (sourceMode === 'upload' && uploadedImgRef.current) {
      const cutCanvas = buildCutoutFromSignaturePhoto(uploadedImgRef.current, photoThreshold);
      photoCutoutCanvasRef.current = cutCanvas;
      cutCanvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        if (photoCutoutUrlRef.current) URL.revokeObjectURL(photoCutoutUrlRef.current);
        photoCutoutUrlRef.current = url;
        setPhotoCutoutUrl(url);
        setHasPhotoSig(true);
        void refreshActiveOverlay();
      }, 'image/png');
    } else if (sourceMode === 'draw') {
      void refreshActiveOverlay();
    }
  }, [photoThreshold, refreshActiveOverlay, sourceMode]);

  // Render preview of selected PDF page using pdfjs-dist
  useEffect(() => {
    if (!pdfBytes || selectedPage < 1) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    setIsRenderingPreview(true);
    setErrorMsg(null);

    void (async () => {
      try {
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        const safePage = Math.min(doc.numPages, Math.max(1, selectedPage));
        const page = await doc.getPage(safePage);
        const vp = page.getViewport({ scale: 1.35 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
          page.cleanup();
          if (!cancelled) {
            setPdfPageAspect(canvas.width / Math.max(1, canvas.height));
            setPdfPreviewUrl(canvas.toDataURL('image/png'));
          }
        }
        await loadingTask.destroy();
      } catch {
        if (!cancelled) {
          setErrorMsg('Gagal merender pratinjau halaman PDF.');
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPreview(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, selectedPage]);

  const toCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = drawCanvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * c.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * c.height,
    };
  };

  const handleDrawDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = drawCanvasRef.current;
    if (!c) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      historyRef.current = [...historyRef.current.slice(-14), ctx.getImageData(0, 0, c.width, c.height)];
      setUndoCount(historyRef.current.length);
      const pt = toCanvasPoint(e);
      drawingRef.current = true;
      lastPtRef.current = pt;
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, penSize / 2, 0, Math.PI * 2);
      ctx.fill();
      setHasDrawn(true);
    }
  };

  const handleDrawMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = drawCanvasRef.current;
    if (!c || !drawingRef.current || !lastPtRef.current) return;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const pt = toCanvasPoint(e);
    const prev = lastPtRef.current;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;

    ctx.strokeStyle = inkColor;
    ctx.lineWidth = penSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
  };

  const handleDrawUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    void refreshActiveOverlay();
  };

  const handleUndoDraw = () => {
    const c = drawCanvasRef.current;
    if (!c || historyRef.current.length === 0) return;
    const prev = historyRef.current.pop();
    setUndoCount(historyRef.current.length);
    if (prev) {
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx?.putImageData(prev, 0, 0);
      const anyInk = prev.data.some((v, idx) => idx % 4 === 3 && v > 8);
      setHasDrawn(anyInk);
      void refreshActiveOverlay();
    }
  };

  const handleClearDraw = () => {
    const c = drawCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx?.clearRect(0, 0, c.width, c.height);
    historyRef.current = [];
    setUndoCount(0);
    setHasDrawn(false);
    setSigOverlayUrl(null);
  };

  const handlePhotoUpload = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file gambar tanda tangan (JPG, PNG, WebP).');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      uploadedImgRef.current = img;
      URL.revokeObjectURL(objUrl);
      const cutCanvas = buildCutoutFromSignaturePhoto(img, photoThreshold);
      photoCutoutCanvasRef.current = cutCanvas;
      cutCanvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        if (photoCutoutUrlRef.current) URL.revokeObjectURL(photoCutoutUrlRef.current);
        photoCutoutUrlRef.current = url;
        setPhotoCutoutUrl(url);
        setHasPhotoSig(true);
        void refreshActiveOverlay();
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setErrorMsg('Gagal membaca foto tanda tangan.');
    };
    img.src = objUrl;
  };

  const handlePdfUpload = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Pilih dokumen berformat .pdf.');
      return;
    }
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(buf);
      const count = doc.getPageCount();
      if (count <= 0) throw new Error('Kosong');
      setPdfFile(file);
      setPdfBytes(buf);
      setPageCount(count);
      setSelectedPage(1);
    } catch {
      setPdfFile(null);
      setPdfBytes(null);
      setPageCount(0);
      setPdfPreviewUrl(null);
      setErrorMsg('Gagal memuat file PDF. Pastikan file tidak terenkripsi kata sandi.');
    }
  };

  const applyPreset = (preset: PositionPreset) => {
    setPosPreset(preset);
    if (preset === 'bottom-right') {
      setPosX(78);
      setPosY(85);
    } else if (preset === 'bottom-left') {
      setPosX(22);
      setPosY(85);
    } else {
      setPosX(50);
      setPosY(85);
    }
  };

  const signatureReady = sourceMode === 'draw' ? hasDrawn : hasPhotoSig;

  const handleDownloadSignaturePng = async () => {
    const activeCanvas = sourceMode === 'draw' ? drawCanvasRef.current : photoCutoutCanvasRef.current;
    if (!activeCanvas) return;
    const blob = await trimCanvasAndExportPng(activeCanvas);
    if (!blob) {
      setErrorMsg('Buat atau unggah tanda tangan terlebih dahulu.');
      return;
    }
    triggerBlobDownload(blob, 'tanda-tangan-sholix.png');
  };

  const handleStampAndDownloadPdf = async () => {
    const activeCanvas = sourceMode === 'draw' ? drawCanvasRef.current : photoCutoutCanvasRef.current;
    if (!activeCanvas || !pdfBytes || !pdfFile) return;

    setIsSavingPdf(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const sigBlob = await trimCanvasAndExportPng(activeCanvas);
      if (!sigBlob) {
        setErrorMsg('Buat atau unggah tanda tangan sebelum menempelkannya ke PDF.');
        return;
      }

      const pdfDoc = await PDFDocument.load(pdfBytes);
      const pngBytes = new Uint8Array(await sigBlob.arrayBuffer());
      const embeddedSig = await pdfDoc.embedPng(pngBytes);

      const targetPage = pdfDoc.getPage(Math.min(pdfDoc.getPageCount() - 1, Math.max(0, selectedPage - 1)));
      const { width: pageW, height: pageH } = targetPage.getSize();

      const targetW = pageW * (sigScalePct / 100);
      const targetH = targetW * (embeddedSig.height / Math.max(1, embeddedSig.width));

      const centerX = pageW * (posX / 100);
      // PDF Y=0 starts at bottom edge whereas UI slider 0..100 is top..bottom
      const centerY = pageH * (1 - posY / 100);

      const drawX = Math.max(4, Math.min(pageW - targetW - 4, centerX - targetW / 2));
      const drawY = Math.max(4, Math.min(pageH - targetH - 4, centerY - targetH / 2));

      targetPage.drawImage(embeddedSig, {
        x: drawX,
        y: drawY,
        width: targetW,
        height: targetH,
      });

      const outBytes = await pdfDoc.save();
      const outBlob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const stem = pdfFile.name.replace(/\.pdf$/i, '') || 'dokumen';
      triggerBlobDownload(outBlob, `${stem}-ttd.pdf`);
      setStatusMsg(`Tanda tangan ditempel pada halaman ${selectedPage} dan berhasil diunduh.`);
    } catch {
      setErrorMsg('Gagal menempelkan tanda tangan ke PDF.');
    } finally {
      setIsSavingPdf(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <div role="tablist" aria-label="Sumber tanda tangan" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'draw'}
              onClick={() => setSourceMode('draw')}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                sourceMode === 'draw'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Gambar di Canvas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'upload'}
              onClick={() => setSourceMode('upload')}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                sourceMode === 'upload'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Upload Foto Tanda Tangan
            </button>
          </div>

          {sourceMode === 'draw' ? (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-white">
                <canvas
                  ref={drawCanvasRef}
                  width={DRAW_W}
                  height={DRAW_H}
                  aria-label="Kanvas tanda tangan digital"
                  onPointerDown={handleDrawDown}
                  onPointerMove={handleDrawMove}
                  onPointerUp={handleDrawUp}
                  onPointerCancel={handleDrawUp}
                  style={{ touchAction: 'none' }}
                  className="block aspect-[640/260] w-full cursor-crosshair"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={inkColor === '#171827'}
                  onClick={() => setInkColor('#171827')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    inkColor === '#171827'
                      ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-block h-3.5 w-3.5 rounded-full bg-[#171827]" aria-hidden="true" />
                  <span>Tinta Hitam</span>
                </button>
                <button
                  type="button"
                  aria-pressed={inkColor === '#1D4ED8'}
                  onClick={() => setInkColor('#1D4ED8')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    inkColor === '#1D4ED8'
                      ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-block h-3.5 w-3.5 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
                  <span>Tinta Biru Tua</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="sig-pen-size"
                  className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
                >
                  <span>Ketebalan Pena</span>
                  <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {penSize} px
                  </span>
                </label>
                <input
                  id="sig-pen-size"
                  type="range"
                  min={2}
                  max={10}
                  step={1}
                  value={penSize}
                  onChange={(e) => setPenSize(Number(e.target.value))}
                  className="h-2.5 w-full accent-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={handleUndoDraw}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!hasDrawn}
                  onClick={handleClearDraw}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
                >
                  <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bersihkan</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <FileDropzone
                id="sig-photo-input"
                accept="image/*"
                label="Unggah Foto Tanda Tangan di Kertas"
                hint="Latar kertas putih otomatis dihapus menjadi transparan"
                onFilesSelected={handlePhotoUpload}
              />

              <div>
                <label
                  htmlFor="sig-threshold"
                  className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
                >
                  <span>Ambang Bersihkan Kertas</span>
                  <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {photoThreshold}
                  </span>
                </label>
                <input
                  id="sig-threshold"
                  type="range"
                  min={10}
                  max={90}
                  value={photoThreshold}
                  onChange={(e) => setPhotoThreshold(Number(e.target.value))}
                  className="h-2.5 w-full accent-[var(--accent)]"
                />
              </div>

              {photoCutoutUrl && (
                <div
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, var(--bg-subtle) 25%, transparent 25%), linear-gradient(-45deg, var(--bg-subtle) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--bg-subtle) 75%), linear-gradient(-45deg, transparent 75%, var(--bg-subtle) 75%)',
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                  }}
                  className="flex min-h-[120px] items-center justify-center rounded-xl border border-[var(--border-soft)] bg-white p-3"
                >
                  <img
                    src={photoCutoutUrl}
                    alt="Pratinjau tanda tangan transparan"
                    className="max-h-[120px] max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!signatureReady}
          onClick={() => void handleDownloadSignaturePng()}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-bold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Unduh PNG Transparan</span>
        </button>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-7">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <PenLine className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Tempel ke Dokumen PDF (Opsional)</span>
            </h3>
            {pdfFile && (
              <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                {pageCount} hal · {formatFilesize(pdfFile.size)}
              </span>
            )}
          </div>

          <FileDropzone
            id="sig-pdf-input"
            accept="application/pdf,.pdf"
            label={pdfFile ? `Ganti PDF (${pdfFile.name})` : 'Pilih File PDF untuk Ditandatangani'}
            hint="Pilih halaman dan atur posisi penempelan secara visual"
            onFilesSelected={(files) => void handlePdfUpload(files)}
          />

          {pdfFile && pageCount > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sig-pdf-page"
                    className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Halaman Tujuan
                  </label>
                  <select
                    id="sig-pdf-page"
                    value={selectedPage}
                    onChange={(e) => setSelectedPage(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                  >
                    {Array.from({ length: pageCount }, (_, i) => i + 1).map((num) => (
                      <option key={num} value={num}>
                        Halaman {num} dari {pageCount}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Preset Posisi Cepat
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'bottom-left' as const, label: 'Kiri' },
                      { id: 'bottom-center' as const, label: 'Tengah' },
                      { id: 'bottom-right' as const, label: 'Kanan' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={posPreset === p.id}
                        onClick={() => applyPreset(p.id)}
                        className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                          posPreset === p.id
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="sig-pos-x"
                    className="mb-1 flex justify-between text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <span>Posisi X</span>
                    <span className="font-mono-tabular">{posX}%</span>
                  </label>
                  <input
                    id="sig-pos-x"
                    type="range"
                    min={10}
                    max={90}
                    value={posX}
                    onChange={(e) => setPosX(Number(e.target.value))}
                    className="h-2.5 w-full accent-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sig-pos-y"
                    className="mb-1 flex justify-between text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <span>Posisi Y</span>
                    <span className="font-mono-tabular">{posY}%</span>
                  </label>
                  <input
                    id="sig-pos-y"
                    type="range"
                    min={10}
                    max={95}
                    value={posY}
                    onChange={(e) => setPosY(Number(e.target.value))}
                    className="h-2.5 w-full accent-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sig-scale"
                    className="mb-1 flex justify-between text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <span>Ukuran</span>
                    <span className="font-mono-tabular">{sigScalePct}%</span>
                  </label>
                  <input
                    id="sig-scale"
                    type="range"
                    min={12}
                    max={55}
                    value={sigScalePct}
                    onChange={(e) => setSigScalePct(Number(e.target.value))}
                    className="h-2.5 w-full accent-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="flex justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
                {isRenderingPreview || !pdfPreviewUrl ? (
                  <div className="flex h-[260px] items-center justify-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
                    <span>Merender pratinjau halaman...</span>
                  </div>
                ) : (
                  <div
                    style={{ aspectRatio: `${pdfPageAspect}` }}
                    className="relative max-h-[340px] w-full max-w-[320px] overflow-hidden rounded-lg border border-[var(--border-default)] bg-white shadow-sm"
                  >
                    <img
                      src={pdfPreviewUrl}
                      alt={`Pratinjau halaman ${selectedPage}`}
                      className="h-full w-full object-contain select-none"
                    />
                    {sigOverlayUrl && (
                      <img
                        src={sigOverlayUrl}
                        alt=""
                        aria-hidden="true"
                        style={{
                          left: `${posX}%`,
                          top: `${posY}%`,
                          width: `${sigScalePct}%`,
                          aspectRatio: `${sigAspect}`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="pointer-events-none absolute rounded border border-dashed border-[var(--accent)] object-contain"
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {statusMsg && !errorMsg && (
            <div
              role="status"
              className="rounded-xl border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] p-3 text-xs font-semibold text-[var(--status-ok-fg)]"
            >
              {statusMsg}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-xs font-semibold text-[var(--status-err-fg)]"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!pdfFile || !signatureReady || isSavingPdf}
          onClick={() => void handleStampAndDownloadPdf()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
        >
          {isSavingPdf ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Menyimpan PDF...</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Tempel & Unduh PDF</span>
            </>
          )}
        </button>
      </SpotlightCard>
    </div>
  );
}
