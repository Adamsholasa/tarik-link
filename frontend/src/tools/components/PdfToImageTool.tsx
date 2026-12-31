import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerDataUrlDownload } from '../utils/browserHelpers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ExportFormat = 'png' | 'jpeg';
type RenderScale = 1 | 1.5 | 2;

interface RenderedPageItem {
  pageNum: number;
  width: number;
  height: number;
  dataUrl: string;
  approxBytes: number;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.round((b64Len * 3) / 4);
}

export default function PdfToImageTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<RenderScale>(1.5);
  const [pages, setPages] = useState<RenderedPageItem[]>([]);
  const [isRendering, setIsRendering] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const renderRunRef = useRef(0);

  useEffect(() => {
    return () => {
      renderRunRef.current += 1;
    };
  }, []);

  const renderPdfFile = async (file: File, outFormat: ExportFormat, outScale: RenderScale) => {
    const runId = ++renderRunRef.current;
    setIsRendering(true);
    setErrorMsg(null);
    setPages([]);
    setProgressText('Membuka dokumen PDF...');

    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    try {
      const buffer = await file.arrayBuffer();
      if (renderRunRef.current !== runId) return;

      loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
      const pdfDoc = await loadingTask.promise;
      if (renderRunRef.current !== runId) {
        await loadingTask.destroy();
        return;
      }

      const total = pdfDoc.numPages;
      setPageCount(total);

      const mime = outFormat === 'png' ? 'image/png' : 'image/jpeg';
      const rendered: RenderedPageItem[] = [];

      for (let num = 1; num <= total; num += 1) {
        if (renderRunRef.current !== runId) break;
        setProgressText(`Merender halaman ${num} dari ${total}...`);

        const page = await pdfDoc.getPage(num);
        const viewport = page.getViewport({ scale: outScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas browser tidak tersedia.');
        }

        if (outFormat === 'jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        page.cleanup();

        const dataUrl =
          outFormat === 'png'
            ? canvas.toDataURL(mime)
            : canvas.toDataURL(mime, 0.92);

        rendered.push({
          pageNum: num,
          width: canvas.width,
          height: canvas.height,
          dataUrl,
          approxBytes: estimateDataUrlBytes(dataUrl),
        });
      }

      await loadingTask.destroy();
      if (renderRunRef.current === runId) {
        setPages(rendered);
        setProgressText(null);
      }
    } catch {
      if (renderRunRef.current === runId) {
        setPages([]);
        setPageCount(0);
        setProgressText(null);
        setErrorMsg('Gagal memproses file PDF. Pastikan file tidak rusak atau terenkripsi sandi.');
      }
    } finally {
      if (renderRunRef.current === runId) {
        setIsRendering(false);
      }
    }
  };

  const handleFilesSelected = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Pilih dokumen berformat .pdf.');
      return;
    }
    setSourceFile(file);
    void renderPdfFile(file, format, scale);
  };

  const handleReRender = () => {
    if (!sourceFile || isRendering) return;
    void renderPdfFile(sourceFile, format, scale);
  };

  const stem = sourceFile?.name.replace(/\.pdf$/i, '') || 'halaman';
  const ext = format === 'png' ? 'png' : 'jpg';

  const handleDownloadAll = async () => {
    for (const item of pages) {
      triggerDataUrlDownload(item.dataUrl, `${stem}-hal-${item.pageNum}.${ext}`);
      await new Promise((resolve) => window.setTimeout(resolve, 220));
    }
  };

  return (
    <div className="space-y-5">
      <SpotlightCard className="space-y-4 p-5 sm:p-6">
        <FileDropzone
          id="pdf-to-img-input"
          accept="application/pdf,.pdf"
          label={sourceFile ? `Ganti File PDF (${sourceFile.name})` : 'Pilih atau Seret 1 File PDF'}
          hint="Diproses 100% lokal di browser tanpa unggah ke server"
          onFilesSelected={handleFilesSelected}
        />

        {sourceFile && pageCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
            <span className="truncate font-semibold text-[var(--text-primary)]">{sourceFile.name}</span>
            <span className="font-mono-tabular shrink-0 text-[var(--text-secondary)]">
              {pageCount} halaman · {formatFilesize(sourceFile.size)}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="pdf-img-format"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Format Gambar
            </label>
            <select
              id="pdf-img-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value="png">PNG (Tajam & Transparan)</option>
              <option value="jpeg">JPEG (Ukuran Ringan)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pdf-img-scale"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Skala Kualitas
            </label>
            <select
              id="pdf-img-scale"
              value={scale}
              onChange={(e) => setScale(Number(e.target.value) as RenderScale)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value={1}>1x (Cepat)</option>
              <option value={1.5}>1.5x (Standar HD)</option>
              <option value={2}>2x (Resolusi Tinggi)</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              disabled={!sourceFile || isRendering}
              onClick={handleReRender}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <RefreshCw className={`h-4 w-4 ${isRendering ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Terapkan & Render Ulang</span>
            </button>
          </div>
        </div>

        {progressText && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)]"
          >
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
            <span>{progressText}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-3 text-sm font-semibold text-[var(--status-err-fg)]"
          >
            {errorMsg}
          </div>
        )}
      </SpotlightCard>

      {pages.length > 0 && (
        <SpotlightCard className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Hasil Render ({pages.length} Halaman)
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Unduh per halaman atau simpan semuanya berurutan.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadAll()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh Semua ({pages.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((item) => (
              <div
                key={item.pageNum}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5"
              >
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  <img
                    src={item.dataUrl}
                    alt={`Halaman ${item.pageNum} ${sourceFile?.name ?? ''}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--text-primary)]">
                    Halaman {item.pageNum}
                  </span>
                  <span className="font-mono-tabular text-[var(--text-secondary)]">
                    {item.width} x {item.height} · {formatFilesize(item.approxBytes)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    triggerDataUrlDownload(item.dataUrl, `${stem}-hal-${item.pageNum}.${ext}`)
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unduh .{ext.toUpperCase()}</span>
                </button>
              </div>
            ))}
          </div>
        </SpotlightCard>
      )}
    </div>
  );
}
