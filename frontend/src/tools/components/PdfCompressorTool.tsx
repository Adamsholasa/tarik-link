import { useRef, useState } from 'react';
import { Download, FileArchive, Loader2 } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type CompressionLevel = 'light' | 'medium' | 'strong';

interface PresetSpec {
  id: CompressionLevel;
  label: string;
  desc: string;
  scale: number;
  jpegQuality: number;
}

const LEVELS: ReadonlyArray<PresetSpec> = [
  {
    id: 'light',
    label: 'Ringan',
    desc: 'Kualitas tinggi, cocok dokumen cetak',
    scale: 1.5,
    jpegQuality: 0.82,
  },
  {
    id: 'medium',
    label: 'Sedang',
    desc: 'Seimbang, ukuran jauh lebih ramping',
    scale: 1.25,
    jpegQuality: 0.65,
  },
  {
    id: 'strong',
    label: 'Kuat',
    desc: 'Ukuran kecil (target < 1-2 MB)',
    scale: 1.0,
    jpegQuality: 0.45,
  },
];

export default function PdfCompressorTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [level, setLevel] = useState<CompressionLevel>('medium');
  const [isCompressing, setIsCompressing] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);

  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultBytes, setResultBytes] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runIdRef = useRef(0);

  const handleFilesSelected = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    setResultBlob(null);
    setResultBytes(0);
    setProgressText(null);

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Pilih dokumen berformat .pdf.');
      return;
    }

    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(buf);
      const count = doc.getPageCount();
      if (count <= 0) throw new Error('PDF kosong');
      setSourceFile(file);
      setPageCount(count);
    } catch {
      setSourceFile(null);
      setPageCount(0);
      setErrorMsg('Gagal membaca file PDF. Pastikan file tidak rusak atau ber-password.');
    }
  };

  const handleCompressPdf = async () => {
    if (!sourceFile || isCompressing) return;
    const runId = ++runIdRef.current;
    const spec = LEVELS.find((l) => l.id === level) ?? LEVELS[1];

    setIsCompressing(true);
    setErrorMsg(null);
    setResultBlob(null);
    setResultBytes(0);
    setProgressPct(5);
    setProgressText('Membaca halaman PDF...');

    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    try {
      const srcBuf = new Uint8Array(await sourceFile.arrayBuffer());
      loadingTask = pdfjsLib.getDocument({ data: srcBuf });
      const pdfJsDoc = await loadingTask.promise;

      const outDoc = await PDFDocument.create();
      const total = pdfJsDoc.numPages;

      for (let num = 1; num <= total; num += 1) {
        if (runIdRef.current !== runId) break;
        setProgressText(`Mengompres halaman ${num} dari ${total}...`);
        setProgressPct(Math.round((num / total) * 88));

        const page = await pdfJsDoc.getPage(num);
        const origVp = page.getViewport({ scale: 1 });
        const renderVp = page.getViewport({ scale: spec.scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(renderVp.width));
        canvas.height = Math.max(1, Math.round(renderVp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas tidak tersedia.');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: renderVp }).promise;
        page.cleanup();

        const jpegBlob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob((b) => resolve(b), 'image/jpeg', spec.jpegQuality);
        });
        if (!jpegBlob) {
          throw new Error('Gagal mengodekan halaman PDF.');
        }

        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        const embeddedJpg = await outDoc.embedJpg(jpegBytes);
        const newPage = outDoc.addPage([origVp.width, origVp.height]);
        newPage.drawImage(embeddedJpg, {
          x: 0,
          y: 0,
          width: origVp.width,
          height: origVp.height,
        });
      }

      await loadingTask.destroy();
      if (runIdRef.current !== runId) return;

      setProgressText('Menyusun file PDF baru...');
      setProgressPct(96);
      const outBytes = await outDoc.save({ useObjectStreams: true });
      const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

      setResultBlob(blob);
      setResultBytes(blob.size);
      setProgressPct(100);
      setProgressText(null);
    } catch {
      if (runIdRef.current === runId) {
        setProgressText(null);
        setErrorMsg('Gagal mengompres file PDF di browser.');
      }
    } finally {
      if (runIdRef.current === runId) {
        setIsCompressing(false);
      }
    }
  };

  const handleDownloadResult = () => {
    if (!resultBlob || !sourceFile) return;
    const stem = sourceFile.name.replace(/\.pdf$/i, '') || 'dokumen';
    triggerBlobDownload(resultBlob, `${stem}-compressed.pdf`);
  };

  const savedPct =
    sourceFile && resultBytes > 0
      ? Math.round(((sourceFile.size - resultBytes) / sourceFile.size) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <SpotlightCard className="space-y-5 p-5 sm:p-6">
        <FileDropzone
          id="pdf-compress-input"
          accept="application/pdf,.pdf"
          label={sourceFile ? `Ganti PDF (${sourceFile.name})` : 'Pilih atau Seret 1 File PDF'}
          hint="Seluruh halaman diproses ulang di browser tanpa unggah ke server"
          onFilesSelected={(files) => void handleFilesSelected(files)}
        />

        {sourceFile && pageCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-xs">
            <span className="truncate font-semibold text-[var(--text-primary)]">{sourceFile.name}</span>
            <span className="font-mono-tabular shrink-0 text-[var(--text-secondary)]">
              {pageCount} halaman · Asli {formatFilesize(sourceFile.size)}
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          <span className="block text-sm font-semibold text-[var(--text-primary)]">
            Tingkat Kompresi
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {LEVELS.map((opt) => {
              const active = level === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLevel(opt.id)}
                  className={`flex min-h-[60px] flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="text-sm font-bold">{opt.label}</span>
                  <span className={`mt-0.5 text-xs ${active ? 'opacity-90' : 'text-[var(--text-secondary)]'}`}>
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={!sourceFile || isCompressing}
          onClick={() => void handleCompressPdf()}
          className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors disabled:opacity-45 ${
            resultBlob
              ? 'border border-[var(--border-default)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              : 'bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]'
          }`}
        >
          {isCompressing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span className="font-mono-tabular">{progressText || `Memproses ${progressPct}%...`}</span>
            </>
          ) : (
            <>
              <FileArchive className="h-4 w-4" aria-hidden="true" />
              <span>Kompres PDF Sekarang</span>
            </>
          )}
        </button>

        {isCompressing && (
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
            />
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

      {resultBlob && sourceFile && (
        <SpotlightCard className="space-y-4 p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">Ukuran Asli</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
                {formatFilesize(sourceFile.size)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">Ukuran Hasil</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
                {formatFilesize(resultBytes)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">Perubahan Ukuran</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--accent)]">
                {savedPct >= 0 ? `Hemat ${savedPct}%` : `Naik ${Math.abs(savedPct)}% (PDF awal sangat kecil)`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadResult}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh PDF Terkompresi</span>
          </button>
        </SpotlightCard>
      )}
    </div>
  );
}
