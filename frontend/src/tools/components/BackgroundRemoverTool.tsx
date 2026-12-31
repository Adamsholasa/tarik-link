import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Download, Loader2, Pipette, Sparkles, Wand2 } from 'lucide-react';

import { FileDropzone, SpotlightCard, SquashToggle } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

type RemovalMode = 'logo' | 'ai';
type BgChoice = 'transparent' | 'white' | 'red' | 'blue' | 'custom';

const MAX_LOGO_EDGE = 1800;

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const BG_OPTIONS: ReadonlyArray<{ id: BgChoice; label: string; hex: string | null }> = [
  { id: 'transparent', label: 'Transparan', hex: null },
  { id: 'white', label: 'Putih', hex: '#FFFFFF' },
  { id: 'red', label: 'Merah Pas Foto', hex: '#D92D20' },
  { id: 'blue', label: 'Biru Pas Foto', hex: '#1D4ED8' },
  { id: 'custom', label: 'Warna Kustom', hex: null },
];

function rgbToHex(c: RgbColor): string {
  return `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function processSolidBackgroundCutout(
  srcImg: HTMLImageElement,
  seedColor: RgbColor,
  seedNormX: number,
  seedNormY: number,
  tolerance: number,
  featherPx: number,
  floodFillOnly: boolean,
): HTMLCanvasElement {
  const scale = Math.min(1, MAX_LOGO_EDGE / Math.max(srcImg.naturalWidth, srcImg.naturalHeight));
  const w = Math.max(1, Math.round(srcImg.naturalWidth * scale));
  const h = Math.max(1, Math.round(srcImg.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(srcImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;

  const maxDist = Math.max(2, tolerance * 2.55);
  const softSpan = Math.max(14, maxDist * 0.35 + featherPx * 10);

  const isBg = new Float32Array(total); // 0 = keep opaque, 1 = full bg

  if (floodFillOnly) {
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryPush = (x: number, y: number) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      const dr = data[idx * 4] - seedColor.r;
      const dg = data[idx * 4 + 1] - seedColor.g;
      const db = data[idx * 4 + 2] - seedColor.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist <= maxDist) {
        isBg[idx] = 1;
        queue[tail++] = idx;
      }
    };

    // Seed edges + user click point
    for (let x = 0; x < w; x += 1) {
      tryPush(x, 0);
      tryPush(x, h - 1);
    }
    for (let y = 0; y < h; y += 1) {
      tryPush(0, y);
      tryPush(w - 1, y);
    }
    tryPush(
      Math.min(w - 1, Math.max(0, Math.round(seedNormX * (w - 1)))),
      Math.min(h - 1, Math.max(0, Math.round(seedNormY * (h - 1)))),
    );

    while (head < tail) {
      const idx = queue[head++];
      const cx = idx % w;
      const cy = (idx - cx) / w;
      tryPush(cx + 1, cy);
      tryPush(cx - 1, cy);
      tryPush(cx, cy + 1);
      tryPush(cx, cy - 1);
    }

    // Soft transition along outer halo of flooded region when tolerance/feather > 0
    if (featherPx > 0 || tolerance > 0) {
      const hard = isBg.slice();
      for (let i = 0; i < total; i += 1) {
        if (hard[i] === 1) continue;
        const cx = i % w;
        const cy = (i - cx) / w;
        let touchesBg = false;
        for (let oy = -1; oy <= 1 && !touchesBg; oy += 1) {
          const ny = cy + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -1; ox <= 1; ox += 1) {
            const nx = cx + ox;
            if (nx < 0 || nx >= w) continue;
            if (hard[ny * w + nx] === 1) {
              touchesBg = true;
              break;
            }
          }
        }
        if (touchesBg) {
          const dr = data[i * 4] - seedColor.r;
          const dg = data[i * 4 + 1] - seedColor.g;
          const db = data[i * 4 + 2] - seedColor.b;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (dist < maxDist + softSpan) {
            isBg[i] = Math.max(0, Math.min(1, 1 - (dist - maxDist) / softSpan));
          }
        }
      }
    }
  } else {
    for (let i = 0; i < total; i += 1) {
      const dr = data[i * 4] - seedColor.r;
      const dg = data[i * 4 + 1] - seedColor.g;
      const db = data[i * 4 + 2] - seedColor.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist <= maxDist) {
        isBg[i] = 1;
      } else if (dist < maxDist + softSpan) {
        isBg[i] = 1 - (dist - maxDist) / softSpan;
      }
    }
  }

  // Optional multi-pixel box feather on alpha map
  let alphaMap = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    alphaMap[i] = (data[i * 4 + 3] / 255) * (1 - isBg[i]);
  }

  const fRad = Math.min(5, Math.max(0, Math.round(featherPx)));
  if (fRad > 0) {
    const blurred = new Float32Array(total);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        if (alphaMap[idx] === 0 || alphaMap[idx] === 1) {
          // Blur only near transitions to keep crisp interiors sharp
          let allSame = true;
          const v0 = alphaMap[idx];
          for (let oy = -1; oy <= 1 && allSame; oy += 1) {
            const ny = Math.min(h - 1, Math.max(0, y + oy));
            for (let ox = -1; ox <= 1; ox += 1) {
              const nx = Math.min(w - 1, Math.max(0, x + ox));
              if (Math.abs(alphaMap[ny * w + nx] - v0) > 0.02) {
                allSame = false;
                break;
              }
            }
          }
          if (allSame) {
            blurred[idx] = v0;
            continue;
          }
        }
        let sum = 0;
        let cnt = 0;
        for (let oy = -fRad; oy <= fRad; oy += 1) {
          const ny = y + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -fRad; ox <= fRad; ox += 1) {
            const nx = x + ox;
            if (nx < 0 || nx >= w) continue;
            sum += alphaMap[ny * w + nx];
            cnt += 1;
          }
        }
        blurred[idx] = cnt > 0 ? sum / cnt : alphaMap[idx];
      }
    }
    alphaMap = blurred;
  }

  for (let i = 0; i < total; i += 1) {
    const a = Math.max(0, Math.min(1, alphaMap[i]));
    data[i * 4 + 3] = Math.round(a * 255);
    // Color decontamination on partial edge pixels to strip solid bg fringe
    if (a > 0.06 && a < 0.94) {
      const safeA = Math.max(0.28, a);
      data[i * 4] = Math.max(0, Math.min(255, Math.round(seedColor.r + (data[i * 4] - seedColor.r) / safeA)));
      data[i * 4 + 1] = Math.max(
        0,
        Math.min(255, Math.round(seedColor.g + (data[i * 4 + 1] - seedColor.g) / safeA)),
      );
      data[i * 4 + 2] = Math.max(
        0,
        Math.min(255, Math.round(seedColor.b + (data[i * 4 + 2] - seedColor.b) / safeA)),
      );
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export default function BackgroundRemoverTool() {
  const [mode, setMode] = useState<RemovalMode>('logo');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [cutoutUrl, setCutoutUrl] = useState<string | null>(null);
  const [finalUrl, setFinalUrl] = useState<string | null>(null);
  const [finalBlob, setFinalBlob] = useState<Blob | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  // Logo / Solid Color controls
  const [pickedColor, setPickedColor] = useState<RgbColor>({ r: 255, g: 255, b: 255 });
  const [seedNorm, setSeedNorm] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [tolerance, setTolerance] = useState(24);
  const [featherPx, setFeatherPx] = useState(1);
  const [floodFillOnly, setFloodFillOnly] = useState(true);

  // Output & Comparison
  const [bgChoice, setBgChoice] = useState<BgChoice>('transparent');
  const [customBgHex, setCustomBgHex] = useState('#7957FF');
  const [splitPct, setSplitPct] = useState(50);

  // AI Mode progress
  const [isAiRunning, setIsAiRunning] = useState(false);
  const [aiStatusText, setAiStatusText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const srcImgRef = useRef<HTMLImageElement | null>(null);
  const origObjUrlRef = useRef<string | null>(null);
  const cutoutObjUrlRef = useRef<string | null>(null);
  const finalObjUrlRef = useRef<string | null>(null);
  const cutoutImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    return () => {
      if (origObjUrlRef.current) URL.revokeObjectURL(origObjUrlRef.current);
      if (cutoutObjUrlRef.current) URL.revokeObjectURL(cutoutObjUrlRef.current);
      if (finalObjUrlRef.current) URL.revokeObjectURL(finalObjUrlRef.current);
    };
  }, []);

  const compositeFinalOutput = useCallback(
    (cutoutImg: HTMLImageElement, choice: BgChoice, customHex: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = cutoutImg.naturalWidth;
      canvas.height = cutoutImg.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const selectedOpt = BG_OPTIONS.find((o) => o.id === choice);
      const fillHex = choice === 'custom' ? customHex : selectedOpt?.hex ?? null;

      if (fillHex) {
        ctx.fillStyle = fillHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(cutoutImg, 0, 0);

      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        if (finalObjUrlRef.current) URL.revokeObjectURL(finalObjUrlRef.current);
        finalObjUrlRef.current = url;
        setFinalBlob(blob);
        setFinalUrl(url);
      }, 'image/png');
    },
    [],
  );

  // Auto-recompute Logo mode cutout whenever controls change
  useEffect(() => {
    const srcImg = srcImgRef.current;
    if (mode !== 'logo' || !srcImg) return;

    const cutoutCanvas = processSolidBackgroundCutout(
      srcImg,
      pickedColor,
      seedNorm.x,
      seedNorm.y,
      tolerance,
      featherPx,
      floodFillOnly,
    );

    let cancelled = false;
    cutoutCanvas.toBlob((blob) => {
      if (cancelled || !blob) return;
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        if (cutoutObjUrlRef.current) URL.revokeObjectURL(cutoutObjUrlRef.current);
        cutoutObjUrlRef.current = url;
        cutoutImgRef.current = img;
        setCutoutUrl(url);
      };
      img.src = url;
    }, 'image/png');

    return () => {
      cancelled = true;
    };
  }, [featherPx, floodFillOnly, mode, pickedColor, seedNorm.x, seedNorm.y, sourceFile, tolerance]);

  // Re-composite existing cutout when changing background choice
  useEffect(() => {
    if (cutoutImgRef.current && cutoutUrl) {
      compositeFinalOutput(cutoutImgRef.current, bgChoice, customBgHex);
    }
  }, [bgChoice, compositeFinalOutput, customBgHex, cutoutUrl]);

  const handleFilesSelected = (files: FileList) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    setAiStatusText(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (origObjUrlRef.current) URL.revokeObjectURL(origObjUrlRef.current);
      origObjUrlRef.current = url;
      srcImgRef.current = img;
      setSourceFile(file);
      setOriginalUrl(url);
      setDims({ w: img.naturalWidth, h: img.naturalHeight });

      // Sample top-left pixel as default background color
      const probe = document.createElement('canvas');
      probe.width = Math.min(8, img.naturalWidth);
      probe.height = Math.min(8, img.naturalHeight);
      const pCtx = probe.getContext('2d');
      if (pCtx) {
        pCtx.drawImage(img, 0, 0, probe.width, probe.height);
        const px = pCtx.getImageData(0, 0, 1, 1).data;
        setPickedColor({ r: px[0], g: px[1], b: px[2] });
        setSeedNorm({ x: 0, y: 0 });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErrorMsg('Gagal membaca gambar di browser.');
    };
    img.src = url;
  };

  const handleRunAiRemoval = async () => {
    if (!sourceFile || isAiRunning) return;
    setIsAiRunning(true);
    setErrorMsg(null);
    setAiStatusText('Memuat model AI pertama kali...');

    try {
      const { removeBackground } = await import('@imgly/background-removal');
      const resultBlob = await removeBackground(sourceFile, {
        model: 'isnet_fp16',
        output: { format: 'image/png', quality: 0.95 },
        progress: (key, current, total) => {
          if (key.startsWith('fetch:')) {
            const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
            setAiStatusText(pct > 0 ? `Memuat model AI... (${pct}%)` : 'Memuat model AI pertama kali...');
          } else {
            const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
            setAiStatusText(pct > 0 ? `Memproses foto (${pct}%)...` : 'Memproses penghapusan latar...');
          }
        },
      });

      const url = URL.createObjectURL(resultBlob);
      const img = new Image();
      img.onload = () => {
        if (cutoutObjUrlRef.current) URL.revokeObjectURL(cutoutObjUrlRef.current);
        cutoutObjUrlRef.current = url;
        cutoutImgRef.current = img;
        setCutoutUrl(url);
        compositeFinalOutput(img, bgChoice, customBgHex);
        setAiStatusText(null);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        setErrorMsg('Hasil model AI tidak dapat dirender.');
      };
      img.src = url;
    } catch {
      setAiStatusText(null);
      setErrorMsg(
        'Model AI gagal dijalankan (mungkin memori perangkat penuh atau model gagal diunduh). Coba perkecil gambar atau gunakan Mode Logo.',
      );
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleSampleCanvasClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!eyedropperActive || mode !== 'logo' || !srcImgRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const img = srcImgRef.current;

    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const sx = Math.min(img.naturalWidth - 1, Math.max(0, Math.round(nx * (img.naturalWidth - 1))));
    const sy = Math.min(img.naturalHeight - 1, Math.max(0, Math.round(ny * (img.naturalHeight - 1))));
    const px = ctx.getImageData(sx, sy, 1, 1).data;
    setPickedColor({ r: px[0], g: px[1], b: px[2] });
    setSeedNorm({ x: nx, y: ny });
    setEyedropperActive(false);
  };

  const handleDownloadResult = (ext: 'png' | 'jpeg') => {
    if (!cutoutImgRef.current || !sourceFile) return;
    const stem = sourceFile.name.replace(/\.[^.]+$/, '') || 'tanpa-bg';

    if (ext === 'png' && finalBlob) {
      triggerBlobDownload(finalBlob, `${stem}-nobg.png`);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = cutoutImgRef.current.naturalWidth;
    canvas.height = cutoutImgRef.current.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const opt = BG_OPTIONS.find((o) => o.id === bgChoice);
    const fillHex = bgChoice === 'custom' ? customBgHex : opt?.hex || '#FFFFFF';
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cutoutImgRef.current, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) triggerBlobDownload(blob, `${stem}-nobg.jpg`);
      },
      'image/jpeg',
      0.92,
    );
  };

  const solidChosen = bgChoice !== 'transparent';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <FileDropzone
            id="bg-remover-input"
            accept="image/*"
            label={sourceFile ? `Ganti Gambar (${sourceFile.name})` : 'Unggah Foto atau Logo'}
            hint="Mendukung PNG, JPG, WebP · 100% di browser"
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

          <div role="tablist" aria-label="Mode penghapusan latar" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'logo'}
              onClick={() => {
                setMode('logo');
                setErrorMsg(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                mode === 'logo'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logo & Warna Solid</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              onClick={() => {
                setMode('ai');
                setErrorMsg(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                mode === 'ai'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI (Foto & Produk)</span>
            </button>
          </div>

          {mode === 'logo' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: rgbToHex(pickedColor) }}
                    className="inline-block h-7 w-7 rounded-lg border border-[var(--border-default)]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Warna Target
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                      {rgbToHex(pickedColor)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!originalUrl}
                  aria-pressed={eyedropperActive}
                  onClick={() => setEyedropperActive((prev) => !prev)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-45 ${
                    eyedropperActive
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  <Pipette className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{eyedropperActive ? 'Klik pada Gambar' : 'Ambil Warna'}</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="bg-tolerance"
                  className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
                >
                  <span>Toleransi Warna</span>
                  <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {tolerance}
                  </span>
                </label>
                <input
                  id="bg-tolerance"
                  type="range"
                  min={0}
                  max={100}
                  value={tolerance}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  className="h-2.5 w-full accent-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="bg-feather"
                  className="mb-1 flex items-center justify-between text-sm font-semibold text-[var(--text-primary)]"
                >
                  <span>Haluskan Tepi (Feather)</span>
                  <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {featherPx} px
                  </span>
                </label>
                <input
                  id="bg-feather"
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={featherPx}
                  onChange={(e) => setFeatherPx(Number(e.target.value))}
                  className="h-2.5 w-full accent-[var(--accent)]"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5">
                <div className="min-w-0">
                  <span
                    id="bg-flood-label"
                    className="block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Hanya Tepi Luar (Flood Fill)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {floodFillOnly
                      ? 'Aktif: melindungi warna senada di bagian dalam logo.'
                      : 'Nonaktif: menghapus semua warna yang cocok di seluruh gambar.'}
                  </p>
                </div>
                <SquashToggle
                  id="bg-flood-switch"
                  checked={floodFillOnly}
                  ariaLabelledBy="bg-flood-label"
                  onToggle={() => setFloodFillOnly((prev) => !prev)}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Mode AI mengunduh model segmentasi ringan saat pertama kali dijalankan (~40 MB), lalu berjalan penuh secara lokal di perangkat Anda.
              </p>
              <button
                type="button"
                disabled={!sourceFile || isAiRunning}
                onClick={() => void handleRunAiRemoval()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
              >
                {isAiRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{aiStatusText || 'Memproses...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Hapus Latar dengan AI</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">
              Latar Akhir Hasil
            </span>
            <div className="flex flex-wrap gap-2">
              {BG_OPTIONS.map((opt) => {
                const active = bgChoice === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBgChoice(opt.id)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {opt.hex && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: opt.hex }}
                        className="inline-block h-3.5 w-3.5 rounded-full border border-black/20"
                      />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}

              {bgChoice === 'custom' && (
                <div className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-2.5">
                  <label htmlFor="bg-custom-hex" className="sr-only">
                    Warna kustom latar
                  </label>
                  <input
                    id="bg-custom-hex"
                    type="color"
                    value={customBgHex}
                    onChange={(e) => setCustomBgHex(e.target.value)}
                    className="h-8 w-9 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                    {customBgHex.toUpperCase()}
                  </span>
                </div>
              )}
            </div>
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

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={!finalUrl}
            onClick={() => handleDownloadResult('png')}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh PNG</span>
          </button>

          {solidChosen && (
            <button
              type="button"
              disabled={!finalUrl}
              onClick={() => handleDownloadResult('jpeg')}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh JPEG</span>
            </button>
          )}
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Pratinjau Sebelum & Sesudah
          </h3>
          {finalUrl && (
            <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
              Pemisah: {splitPct}%
            </span>
          )}
        </div>

        {!originalUrl ? (
          <div className="flex min-h-[280px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Unggah foto atau logo untuk menghapus latar secara instan atau dengan AI.
          </div>
        ) : eyedropperActive && mode === 'logo' ? (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--accent)]">
              Ketuk bagian latar pada gambar asli di bawah untuk mengambil sampel warna.
            </p>
            <div
              onClick={handleSampleCanvasClick}
              className="relative mx-auto cursor-crosshair overflow-hidden rounded-xl border-2 border-[var(--accent)] bg-[var(--bg-ground)]"
            >
              <img
                src={originalUrl}
                alt="Pilih warna latar dari gambar"
                className="block max-h-[380px] w-full object-contain select-none"
              />
            </div>
          </div>
        ) : !finalUrl ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <img
              src={originalUrl}
              alt="Gambar asli"
              className="max-h-[340px] max-w-full rounded-lg object-contain"
            />
            {mode === 'ai' && (
              <p className="text-xs text-[var(--text-secondary)]">
                Klik "Hapus Latar dengan AI" pada panel kiri untuk memproses gambar ini.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div
              style={{
                backgroundImage:
                  'linear-gradient(45deg, var(--bg-subtle) 25%, transparent 25%), linear-gradient(-45deg, var(--bg-subtle) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--bg-subtle) 75%), linear-gradient(-45deg, transparent 75%, var(--bg-subtle) 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              }}
              className="relative mx-auto overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            >
              <img
                src={finalUrl}
                alt="Hasil sesudah hapus background"
                className="block max-h-[380px] w-full object-contain select-none"
              />

              <div
                aria-hidden="true"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                className="pointer-events-none absolute inset-0 bg-[var(--bg-ground)]"
              >
                <img
                  src={originalUrl}
                  alt=""
                  className="block h-full w-full object-contain select-none"
                />
              </div>

              <div
                aria-hidden="true"
                style={{ left: `${splitPct}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[var(--accent)]"
              />

              <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white">
                Sebelum
              </span>
              <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white">
                Sesudah
              </span>
            </div>

            <div>
              <label
                htmlFor="bg-compare-slider"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Geser pemisah Before / After
              </label>
              <input
                id="bg-compare-slider"
                type="range"
                min={0}
                max={100}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="h-11 w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
