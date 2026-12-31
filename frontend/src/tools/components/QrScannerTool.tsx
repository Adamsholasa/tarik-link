import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Check, Copy, ExternalLink, SwitchCamera } from 'lucide-react';
import jsQR from 'jsqr';

import { FileDropzone, SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText } from '../utils/browserHelpers';

type ScanSourceTab = 'upload' | 'camera';
type FacingMode = 'environment' | 'user';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

function parseSafeExternalUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // Not a valid URL.
  }
  return null;
}

async function decodeQrFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const hits = await detector.detect(canvas);
      const val = hits.find((h) => Boolean(h.rawValue?.trim()))?.rawValue?.trim();
      if (val) return val;
    } catch {
      // Fall back to jsQR below.
    }
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data?.trim() || null;
}

export default function QrScannerTool() {
  const [activeTab, setActiveTab] = useState<ScanSourceTab>('upload');
  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (previewSrc) URL.revokeObjectURL(previewSrc);
    };
  }, [previewSrc, stopCamera]);

  const startCamera = useCallback(
    async (mode: FacingMode) => {
      stopCamera();
      setErrorMsg(null);
      setStatusMsg(null);

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setErrorMsg('Browser ini belum mendukung akses kamera langsung. Gunakan tab Upload Gambar.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setStatusMsg('Arahkan QR Code ke dalam bingkai kamera.');

        const tick = async () => {
          const video = videoRef.current;
          if (!video || !streamRef.current) return;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            if (!canvasRef.current) {
              canvasRef.current = document.createElement('canvas');
            }
            const canvas = canvasRef.current;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const found = await decodeQrFromCanvas(canvas);
              if (found) {
                setScanResult(found);
                setStatusMsg('QR Code berhasil terbaca dari kamera.');
                stopCamera();
                return;
              }
            }
          }
          timerRef.current = window.setTimeout(() => void tick(), 200);
        };

        timerRef.current = window.setTimeout(() => void tick(), 250);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMsg(
            'Izin kamera ditolak oleh browser. Izinkan akses kamera pada pengaturan situs lalu coba lagi.',
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMsg('Perangkat tidak memiliki kamera yang aktif.');
        } else {
          setErrorMsg('Tidak dapat memulai kamera. Coba tutup aplikasi lain yang memakai kamera.');
        }
      }
    },
    [stopCamera],
  );

  const handleSwitchTab = (tab: ScanSourceTab) => {
    if (tab !== 'camera') {
      stopCamera();
    }
    setErrorMsg(null);
    setActiveTab(tab);
  };

  const handleFilesSelected = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file gambar yang berisi QR Code (PNG, JPG, WebP).');
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      setPreviewSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const decoded = await decodeQrFromCanvas(canvas);
      if (decoded) {
        setScanResult(decoded);
        setStatusMsg('QR Code berhasil dipindai dari gambar.');
      } else {
        setErrorMsg('QR Code tidak terdeteksi di gambar ini. Pastikan gambar jelas dan tidak terpotong.');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setErrorMsg('Gagal membaca file gambar.');
    };
    img.src = objUrl;
  };

  const detectedUrl = scanResult ? parseSafeExternalUrl(scanResult) : null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-6">
        <div className="space-y-4">
          <div role="tablist" aria-label="Sumber pindai QR Code" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'upload'}
              onClick={() => handleSwitchTab('upload')}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                activeTab === 'upload'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Upload Gambar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'camera'}
              onClick={() => handleSwitchTab('camera')}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                activeTab === 'camera'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Kamera Langsung
            </button>
          </div>

          {activeTab === 'upload' ? (
            <div className="space-y-4">
              <FileDropzone
                id="qr-scan-file"
                accept="image/*"
                label="Unggah atau Seret Gambar QR Code"
                hint="Mendukung PNG, JPG, WebP langsung di browser"
                onFilesSelected={handleFilesSelected}
              />

              {previewSrc && (
                <div className="flex max-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
                  <img
                    src={previewSrc}
                    alt="Pratinjau gambar QR"
                    className="max-h-[220px] max-w-full rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-sm text-[var(--text-secondary)]">
                    <Camera className="h-8 w-8 opacity-60" aria-hidden="true" />
                    <span>Tekan tombol Mulai Kamera di bawah untuk memindai langsung.</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Mulai Kamera</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] px-4 text-sm font-bold text-[var(--status-err-fg)]"
                  >
                    <CameraOff className="h-4 w-4" aria-hidden="true" />
                    <span>Hentikan Kamera</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const next: FacingMode = facingMode === 'environment' ? 'user' : 'environment';
                    setFacingMode(next);
                    if (cameraActive) {
                      void startCamera(next);
                    }
                  }}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <SwitchCamera className="h-4 w-4" aria-hidden="true" />
                  <span>{facingMode === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}</span>
                </button>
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
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Hasil Pindai QR Code</h3>
            {detectedUrl && (
              <span className="rounded-lg border border-[var(--status-ok-fg)] bg-[var(--status-ok-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--status-ok-fg)]">
                Tautan URL Terdeteksi
              </span>
            )}
          </div>

          <textarea
            readOnly
            rows={7}
            aria-label="Teks hasil pindai QR Code"
            value={scanResult}
            placeholder="Isi teks atau URL dari QR Code akan muncul di sini..."
            className="font-mono-tabular w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          {detectedUrl && (
            <a
              href={detectedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span>Buka Tautan</span>
            </a>
          )}

          <button
            type="button"
            disabled={!scanResult}
            onClick={async () => {
              if (await copyPlainText(scanResult)) {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }
            }}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Salin Hasil</span>
              </>
            )}
          </button>
        </div>
      </SpotlightCard>
    </div>
  );
}
