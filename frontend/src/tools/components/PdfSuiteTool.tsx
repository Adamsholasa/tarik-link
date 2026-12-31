import { useState, type ChangeEvent } from 'react';
import { PDFDocument } from 'pdf-lib';
import { ArrowDown, ArrowUp, Download, Trash2, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

type PdfTab = 'images-to-pdf' | 'merge-pdf';
type PageMode = 'a4' | 'fit';

interface QueuedImage {
  id: string;
  file: File;
}

interface QueuedPdf {
  id: string;
  file: File;
  pageCount: number;
}

function swapItems<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (toIdx < 0 || toIdx >= list.length) {
    return list;
  }
  const copy = [...list];
  const temp = copy[fromIdx];
  copy[fromIdx] = copy[toIdx];
  copy[toIdx] = temp;
  return copy;
}

async function normalizeImageBytesForPdf(file: File): Promise<{
  bytes: Uint8Array;
  kind: 'jpg' | 'png';
}> {
  const lower = file.type.toLowerCase();
  if (lower === 'image/jpeg' || lower === 'image/jpg') {
    return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'jpg' };
  }
  if (lower === 'image/png') {
    return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'png' };
  }

  // Fallback for WebP / BMP / GIF: draw to Canvas and export PNG for pdf-lib.
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Format gambar ${file.name} tidak didukung.`));
      el.src = objUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Gagal membuat Canvas konversi PNG.');
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Konversi PNG gagal.'))), 'image/png');
    });
    return { bytes: new Uint8Array(await pngBlob.arrayBuffer()), kind: 'png' };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export default function PdfSuiteTool() {
  const [activeTab, setActiveTab] = useState<PdfTab>('images-to-pdf');
  const [pageMode, setPageMode] = useState<PageMode>('a4');
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [pdfs, setPdfs] = useState<QueuedPdf[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleImageFiles = (event: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const picked = Array.from(event.target.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (picked.length === 0) {
      setErrorMsg('Pilih file gambar JPG, PNG, atau WebP.');
      return;
    }
    setImages((prev) => [
      ...prev,
      ...picked.map((file) => ({
        id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
        file,
      })),
    ]);
    event.target.value = '';
  };

  const handlePdfFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const picked = Array.from(event.target.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    event.target.value = '';
    if (picked.length === 0) {
      setErrorMsg('Pilih file dokumen dengan format .pdf.');
      return;
    }

    setIsBusy(true);
    try {
      const loaded: QueuedPdf[] = [];
      for (const file of picked) {
        const bytes = await file.arrayBuffer();
        const doc = await PDFDocument.load(bytes);
        loaded.push({
          id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          pageCount: doc.getPageCount(),
        });
      }
      setPdfs((prev) => [...prev, ...loaded]);
    } catch {
      setErrorMsg('Salah satu file PDF tidak dapat dibaca atau dilindungi kata sandi.');
    } finally {
      setIsBusy(false);
    }
  };

  const buildImagesPdf = async () => {
    if (images.length === 0) {
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const pdfDoc = await PDFDocument.create();
      const A4_WIDTH = 595.28;
      const A4_HEIGHT = 841.89;
      const MARGIN = 24;

      for (const item of images) {
        const normalized = await normalizeImageBytesForPdf(item.file);
        const embedded =
          normalized.kind === 'jpg'
            ? await pdfDoc.embedJpg(normalized.bytes)
            : await pdfDoc.embedPng(normalized.bytes);

        if (pageMode === 'fit') {
          const page = pdfDoc.addPage([embedded.width, embedded.height]);
          page.drawImage(embedded, {
            x: 0,
            y: 0,
            width: embedded.width,
            height: embedded.height,
          });
        } else {
          const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          const maxW = A4_WIDTH - MARGIN * 2;
          const maxH = A4_HEIGHT - MARGIN * 2;
          const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          page.drawImage(embedded, {
            x: (A4_WIDTH - drawW) / 2,
            y: (A4_HEIGHT - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
      }

      const outBytes = await pdfDoc.save();
      const bufferCopy = new Uint8Array(outBytes);
      triggerBlobDownload(new Blob([bufferCopy], { type: 'application/pdf' }), 'gambar-ke-pdf.pdf');
      setStatusMsg(`PDF berhasil dibuat (${images.length} halaman) dan mulai diunduh.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat file PDF dari gambar.');
    } finally {
      setIsBusy(false);
    }
  };

  const mergePdfFiles = async () => {
    if (pdfs.length < 2) {
      setErrorMsg('Tambahkan minimal 2 file PDF untuk digabungkan.');
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const merged = await PDFDocument.create();
      let totalPages = 0;

      for (const item of pdfs) {
        const srcDoc = await PDFDocument.load(await item.file.arrayBuffer());
        const copiedPages = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
        copiedPages.forEach((p) => merged.addPage(p));
        totalPages += copiedPages.length;
      }

      const outBytes = await merged.save();
      const bufferCopy = new Uint8Array(outBytes);
      triggerBlobDownload(new Blob([bufferCopy], { type: 'application/pdf' }), 'gabungan-dokumen.pdf');
      setStatusMsg(`Berhasil menggabungkan ${pdfs.length} file (${totalPages} halaman total).`);
    } catch {
      setErrorMsg('Gagal menggabungkan PDF. Pastikan tidak ada file yang terenkripsi.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <SpotlightCard className="space-y-4 p-4 sm:p-5">
      <div role="tablist" aria-label="Pilih mode PDF" className="flex gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'images-to-pdf'}
          onClick={() => {
            setActiveTab('images-to-pdf');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
            activeTab === 'images-to-pdf'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Gambar ke PDF
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'merge-pdf'}
          onClick={() => {
            setActiveTab('merge-pdf');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
            activeTab === 'merge-pdf'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Gabung PDF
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

      {statusMsg && !errorMsg && (
        <div
          role="status"
          className="rounded-xl border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] p-3 text-sm font-semibold text-[var(--status-ok-fg)]"
        >
          {statusMsg}
        </div>
      )}

      {activeTab === 'images-to-pdf' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pdf-images-input"
                className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
              >
                <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Tambah Gambar (JPG, PNG, WebP)</span>
              </label>
              <input
                id="pdf-images-input"
                type="file"
                accept="image/*"
                multiple
                onChange={handleImageFiles}
                className="sr-only"
              />
            </div>

            <div>
              <label
                htmlFor="pdf-page-size"
                className="sr-only"
              >
                Ukuran Halaman PDF
              </label>
              <select
                id="pdf-page-size"
                value={pageMode}
                onChange={(e) => setPageMode(e.target.value as PageMode)}
                className="min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="a4">Ukuran Halaman: A4 (Standar)</option>
                <option value="fit">Ukuran Halaman: Ikuti Ukuran Gambar</option>
              </select>
            </div>
          </div>

          {images.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5 text-center text-sm text-[var(--text-secondary)]">
              Belum ada gambar dipilih. Tambahkan gambar lalu atur urutannya sebelum ekspor ke PDF.
            </p>
          ) : (
            <ul className="space-y-2">
              {images.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {idx + 1}. {item.file.name}
                    </p>
                    <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                      {formatFilesize(item.file.size)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => setImages((prev) => swapItems(prev, idx, idx - 1))}
                      aria-label={`Naikkan urutan ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => setImages((prev) => swapItems(prev, idx, idx + 1))}
                      aria-label={`Turunkan urutan ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((x) => x.id !== item.id))}
                      aria-label={`Hapus ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--status-err-fg)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            disabled={images.length === 0 || isBusy}
            onClick={() => void buildImagesPdf()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isBusy ? 'Memproses PDF...' : 'Buat & Unduh PDF'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label
              htmlFor="pdf-merge-input"
              className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
            >
              <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Tambah File PDF (2 File atau Lebih)</span>
            </label>
            <input
              id="pdf-merge-input"
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={(e) => void handlePdfFiles(e)}
              className="sr-only"
            />
          </div>

          {pdfs.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5 text-center text-sm text-[var(--text-secondary)]">
              Tambahkan minimal 2 file PDF untuk digabungkan langsung di browser Anda.
            </p>
          ) : (
            <ul className="space-y-2">
              {pdfs.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {idx + 1}. {item.file.name}
                    </p>
                    <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                      {item.pageCount} halaman · {formatFilesize(item.file.size)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => setPdfs((prev) => swapItems(prev, idx, idx - 1))}
                      aria-label={`Naikkan urutan ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pdfs.length - 1}
                      onClick={() => setPdfs((prev) => swapItems(prev, idx, idx + 1))}
                      aria-label={`Turunkan urutan ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfs((prev) => prev.filter((x) => x.id !== item.id))}
                      aria-label={`Hapus ${item.file.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-soft)] text-[var(--status-err-fg)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            disabled={pdfs.length < 2 || isBusy}
            onClick={() => void mergePdfFiles()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isBusy ? 'Menggabungkan PDF...' : 'Gabungkan & Unduh PDF'}</span>
          </button>
        </div>
      )}
    </SpotlightCard>
  );
}
