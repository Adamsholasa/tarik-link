import { useState, type ChangeEvent } from 'react';
import { degrees, PDFDocument } from 'pdf-lib';
import { Download, Upload } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

const ROTATION_OPTIONS = [0, 90, 180, 270] as const;

function parsePageSelection(rawInput: string, totalPages: number): number[] {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }

  const seen = new Set<number>();
  const ordered: number[] = [];
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        throw new Error(`Rentang "${part}" di luar batas halaman (1 sampai ${totalPages}).`);
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p - 1)) {
          seen.add(p - 1);
          ordered.push(p - 1);
        }
      }
      continue;
    }

    if (!/^\d+$/.test(part)) {
      throw new Error(`Format halaman "${part}" tidak valid. Gunakan angka atau rentang seperti 1-3, 5.`);
    }
    const single = Number(part);
    if (single < 1 || single > totalPages) {
      throw new Error(`Halaman ${single} di luar batas dokumen (1 sampai ${totalPages}).`);
    }
    if (!seen.has(single - 1)) {
      seen.add(single - 1);
      ordered.push(single - 1);
    }
  }

  if (ordered.length === 0) {
    throw new Error('Pilih minimal satu halaman untuk diproses.');
  }
  return ordered;
}

export default function PdfSplitTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [pageRange, setPageRange] = useState<string>('');
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setErrorMsg(null);
    setStatusMsg(null);
    if (!file) {
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Pilih file dokumen berformat .pdf.');
      return;
    }

    setIsBusy(true);
    try {
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const count = doc.getPageCount();
      if (count <= 0) {
        throw new Error('Dokumen PDF tidak memiliki halaman.');
      }
      setSourceFile(file);
      setPageCount(count);
      setPageRange(count === 1 ? '1' : `1-${count}`);
    } catch {
      setSourceFile(null);
      setPageCount(0);
      setErrorMsg('Gagal membaca PDF. Pastikan file tidak rusak atau terenkripsi.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleProcessPdf = async () => {
    if (!sourceFile || pageCount <= 0) {
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);

    let indices: number[];
    try {
      indices = parsePageSelection(pageRange, pageCount);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rentang halaman tidak valid.');
      return;
    }

    setIsBusy(true);
    try {
      const srcDoc = await PDFDocument.load(await sourceFile.arrayBuffer());
      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(srcDoc, indices);

      copied.forEach((page) => {
        if (rotationDeg !== 0) {
          const currentAngle = page.getRotation().angle;
          page.setRotation(degrees((currentAngle + rotationDeg) % 360));
        }
        outDoc.addPage(page);
      });

      const outBytes = await outDoc.save();
      const stem = sourceFile.name.replace(/\.pdf$/i, '') || 'dokumen';
      triggerBlobDownload(
        new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
        `${stem}-split.pdf`,
      );
      setStatusMsg(
        `Berhasil mengekstrak ${indices.length} halaman (rotasi ${rotationDeg} derajat) dan mulai diunduh.`,
      );
    } catch {
      setErrorMsg('Gagal memproses file PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <SpotlightCard className="space-y-4 p-4 sm:p-5">
      <div>
        <label
          htmlFor="pdf-split-input"
          className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
        >
          <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{sourceFile ? `Ganti File PDF (${sourceFile.name})` : 'Pilih 1 File PDF Lokal'}</span>
        </label>
        <input
          id="pdf-split-input"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
        />
      </div>

      {sourceFile && pageCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-[var(--text-primary)]">{sourceFile.name}</span>
          <span className="font-mono-tabular text-[var(--text-secondary)]">
            {pageCount} halaman · {formatFilesize(sourceFile.size)}
          </span>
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

      {statusMsg && !errorMsg && (
        <div
          role="status"
          className="rounded-xl border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] p-3 text-sm font-semibold text-[var(--status-ok-fg)]"
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="pdf-split-range"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Halaman yang Diambil
            </label>
            {pageCount > 0 && (
              <button
                type="button"
                onClick={() => setPageRange(pageCount === 1 ? '1' : `1-${pageCount}`)}
                className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-subtle)]"
              >
                Semua (1-{pageCount})
              </button>
            )}
          </div>
          <input
            id="pdf-split-range"
            type="text"
            disabled={!sourceFile}
            value={pageRange}
            onChange={(e) => setPageRange(e.target.value)}
            placeholder="Contoh: 1-3, 5"
            className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)] disabled:opacity-50"
          />
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Pisahkan nomor atau rentang halaman dengan koma, misalnya `1-2, 4`.
          </p>
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
            Putar Halaman (Searah Jarum Jam)
          </span>
          <div className="grid grid-cols-4 gap-2">
            {ROTATION_OPTIONS.map((deg) => {
              const active = rotationDeg === deg;
              return (
                <button
                  key={deg}
                  type="button"
                  disabled={!sourceFile}
                  onClick={() => setRotationDeg(deg)}
                  className={`font-mono-tabular min-h-[46px] rounded-xl border text-xs font-bold transition-colors disabled:opacity-50 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {deg}°
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={!sourceFile || pageCount <= 0 || isBusy}
        onClick={() => void handleProcessPdf()}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>{isBusy ? 'Memproses PDF...' : 'Proses & Unduh PDF'}</span>
      </button>
    </SpotlightCard>
  );
}
