import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileAudio, Scissors } from 'lucide-react';

import { FileDropzone, SpotlightCard, SquashToggle } from '../../components/MotionPrimitives';
import { formatFilesize } from '../../utils/formatters';
import { triggerBlobDownload } from '../utils/browserHelpers';

type SampleQuality = 'standard' | 'light';

interface DecodedAudioMeta {
  fileName: string;
  fileSize: number;
  durationSec: number;
  sourceSampleRate: number;
  sourceChannels: number;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

async function encodeAudioBufferToWavBlob(
  buffer: AudioBuffer,
  onProgress: (pct: number) => void,
): Promise<Blob> {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const totalFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = totalFrames * blockAlign;
  const wavArray = new Uint8Array(44 + dataByteLength);
  const view = new DataView(wavArray.buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channelData.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  const chunkFrames = 32768;
  for (let start = 0; start < totalFrames; start += chunkFrames) {
    const end = Math.min(totalFrames, start + chunkFrames);
    for (let i = start; i < end; i += 1) {
      for (let ch = 0; ch < numChannels; ch += 1) {
        const clamped = Math.max(-1, Math.min(1, channelData[ch][i]));
        const sample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
        view.setInt16(offset, Math.round(sample), true);
        offset += 2;
      }
    }
    const pct = Math.min(99, Math.round((end / totalFrames) * 100));
    onProgress(pct);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  onProgress(100);
  return new Blob([wavArray], { type: 'audio/wav' });
}

export default function VideoToAudioTool() {
  const [meta, setMeta] = useState<DecodedAudioMeta | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [extractedAudioUrl, setExtractedAudioUrl] = useState<string | null>(null);
  const [extractedSize, setExtractedSize] = useState<number>(0);

  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(0);
  const [quality, setQuality] = useState<SampleQuality>('standard');
  const [normalizeVolume, setNormalizeVolume] = useState(false);

  const [isDecoding, setIsDecoding] = useState(false);
  const [isEncoding, setIsEncoding] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const extractedBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    return () => {
      if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    };
  }, [sourcePreviewUrl]);

  useEffect(() => {
    return () => {
      if (extractedAudioUrl) URL.revokeObjectURL(extractedAudioUrl);
    };
  }, [extractedAudioUrl]);

  const handleFilesSelected = async (files: FileList) => {
    const picked = files[0];
    if (!picked) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setIsDecoding(true);
    setProgressPct(0);
    decodedBufferRef.current = null;
    extractedBlobRef.current = null;
    setExtractedAudioUrl(null);
    setExtractedSize(0);

    const previewUrl = URL.createObjectURL(picked);
    setSourcePreviewUrl(previewUrl);

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      setIsDecoding(false);
      setErrorMsg('Browser Anda belum mendukung Web Audio API untuk membaca trek audio video.');
      return;
    }

    const ctx = new AudioCtx();
    try {
      const arrayBuffer = await picked.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      decodedBufferRef.current = audioBuffer;
      const dur = Math.max(0.1, Number(audioBuffer.duration.toFixed(1)));
      setMeta({
        fileName: picked.name,
        fileSize: picked.size,
        durationSec: dur,
        sourceSampleRate: audioBuffer.sampleRate,
        sourceChannels: audioBuffer.numberOfChannels,
      });
      setTrimStartSec(0);
      setTrimEndSec(dur);
      setStatusMsg('Trek audio video berhasil dibaca. Siap diekstrak ke WAV.');
    } catch {
      setMeta(null);
      setErrorMsg('Gagal membaca audio dari file tersebut. Pastikan video memiliki trek audio yang didukung browser.');
    } finally {
      setIsDecoding(false);
      void ctx.close().catch(() => {});
    }
  };

  const trimDuration = useMemo(() => {
    if (!meta) return 0;
    return Math.max(0.1, Number((trimEndSec - trimStartSec).toFixed(1)));
  }, [meta, trimEndSec, trimStartSec]);

  const estimatedWavBytes = useMemo(() => {
    if (!meta) return 0;
    const targetRate = quality === 'standard' ? 44100 : 22050;
    const targetChannels = quality === 'standard' ? 2 : 1;
    return 44 + Math.ceil(trimDuration * targetRate) * targetChannels * 2;
  }, [meta, quality, trimDuration]);

  const outputBaseName = useMemo(() => {
    if (!meta) return 'audio-ekstrak';
    const dot = meta.fileName.lastIndexOf('.');
    const base = dot > 0 ? meta.fileName.slice(0, dot) : meta.fileName;
    return base.replace(/[^a-zA-Z0-9_-]/g, '-');
  }, [meta]);

  const handleExtractWav = async () => {
    const sourceBuffer = decodedBufferRef.current;
    if (!sourceBuffer || !meta) return;

    setIsEncoding(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setProgressPct(5);

    try {
      const targetRate = quality === 'standard' ? 44100 : 22050;
      const targetChannels = quality === 'standard' ? 2 : 1;
      const safeStart = Math.max(0, Math.min(trimStartSec, sourceBuffer.duration - 0.1));
      const safeDur = Math.max(0.1, Math.min(trimEndSec - safeStart, sourceBuffer.duration - safeStart));
      const frameCount = Math.max(1, Math.ceil(safeDur * targetRate));

      const offlineCtx = new OfflineAudioContext(targetChannels, frameCount, targetRate);
      const srcNode = offlineCtx.createBufferSource();
      srcNode.buffer = sourceBuffer;
      srcNode.connect(offlineCtx.destination);
      srcNode.start(0, safeStart, safeDur);

      setProgressPct(20);
      const rendered = await offlineCtx.startRendering();

      if (normalizeVolume) {
        let maxPeak = 0;
        for (let ch = 0; ch < rendered.numberOfChannels; ch += 1) {
          const data = rendered.getChannelData(ch);
          for (let i = 0; i < data.length; i += 1) {
            const abs = Math.abs(data[i]);
            if (abs > maxPeak) maxPeak = abs;
          }
        }
        if (maxPeak > 0.001 && maxPeak < 0.95) {
          const gain = 0.95 / maxPeak;
          for (let ch = 0; ch < rendered.numberOfChannels; ch += 1) {
            const data = rendered.getChannelData(ch);
            for (let i = 0; i < data.length; i += 1) {
              data[i] = Math.max(-1, Math.min(1, data[i] * gain));
            }
          }
        }
      }

      const wavBlob = await encodeAudioBufferToWavBlob(rendered, (pct) => {
        setProgressPct(Math.max(25, pct));
      });

      extractedBlobRef.current = wavBlob;
      const url = URL.createObjectURL(wavBlob);
      setExtractedAudioUrl(url);
      setExtractedSize(wavBlob.size);
      triggerBlobDownload(wavBlob, `${outputBaseName}.wav`);
      setStatusMsg(`Audio ${outputBaseName}.wav selesai diproses dan diunduh.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor audio WAV.');
    } finally {
      setIsEncoding(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="space-y-5 p-5 sm:p-6 lg:col-span-7">
        <FileDropzone
          id="video-to-audio-input"
          accept="video/*,audio/*,.mp4,.webm,.mov,.mkv,.m4v"
          onFilesSelected={handleFilesSelected}
          label={isDecoding ? 'Membaca trek audio video...' : 'Pilih atau seret file video lokal'}
          hint="Mendukung MP4, WebM, MOV, atau file media lokal tanpa upload ke server"
        />

        {meta ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 sm:grid-cols-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Nama File</p>
                <p className="mt-1 truncate text-sm font-bold text-[var(--text-primary)]">
                  {meta.fileName}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Durasi Asli</p>
                <p className="mt-1 text-sm font-bold font-mono-tabular text-[var(--text-primary)]">
                  {formatClock(meta.durationSec)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Ukuran Video</p>
                <p className="mt-1 text-sm font-bold font-mono-tabular text-[var(--text-primary)]">
                  {formatFilesize(meta.fileSize)}
                </p>
              </div>
            </div>

            {sourcePreviewUrl && (
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-2">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  Pratinjau Audio Sumber
                </p>
                <audio controls src={sourcePreviewUrl} className="w-full" />
              </div>
            )}

            <div className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                  <Scissors className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  Potong Audio (Detik Mulai & Selesai)
                </span>
                <span className="text-xs font-semibold font-mono-tabular text-[var(--text-secondary)]">
                  Durasi hasil: {trimDuration.toFixed(1)} dtk
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="vta-trim-start"
                    className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Mulai (detik)
                  </label>
                  <input
                    id="vta-trim-start"
                    type="number"
                    min={0}
                    max={Math.max(0, Number((trimEndSec - 0.1).toFixed(1)))}
                    step={0.1}
                    value={trimStartSec}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value) || 0;
                      setTrimStartSec(Math.max(0, Math.min(val, trimEndSec - 0.1)));
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="vta-trim-end"
                    className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Selesai (detik)
                  </label>
                  <input
                    id="vta-trim-end"
                    type="number"
                    min={Number((trimStartSec + 0.1).toFixed(1))}
                    max={meta.durationSec}
                    step={0.1}
                    value={trimEndSec}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value) || meta.durationSec;
                      setTrimEndSec(Math.min(meta.durationSec, Math.max(val, trimStartSec + 0.1)));
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center">
            <FileAudio className="mb-2.5 h-8 w-8 text-[var(--text-secondary)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Belum ada video dipilih
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Audio akan didekode langsung memakai Web Audio API di browser perangkat Anda.
            </p>
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-5">
          <div>
            <label
              htmlFor="vta-quality-select"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Kualitas Sampel Output (.wav)
            </label>
            <select
              id="vta-quality-select"
              value={quality}
              onChange={(e) => setQuality(e.target.value as SampleQuality)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value="standard">Standar (44.1 kHz Stereo)</option>
              <option value="light">Ringan (22 kHz Mono, hemat ukuran)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-4 py-3">
            <div>
              <p id="vta-norm-label" className="text-sm font-semibold text-[var(--text-primary)]">
                Normalisasi Volume
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Angkat suara video yang pelan agar terdengar lebih merata.
              </p>
            </div>
            <SquashToggle
              checked={normalizeVolume}
              ariaLabelledBy="vta-norm-label"
              onToggle={() => setNormalizeVolume((prev) => !prev)}
            />
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Estimasi Ukuran WAV</span>
              <span className="font-bold font-mono-tabular text-[var(--text-primary)]">
                {meta ? formatFilesize(estimatedWavBytes) : '-'}
              </span>
            </div>
            {extractedSize > 0 && (
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Ukuran Hasil Aktual</span>
                <span className="font-bold font-mono-tabular text-[var(--status-ok-fg)]">
                  {formatFilesize(extractedSize)}
                </span>
              </div>
            )}
          </div>

          {isEncoding && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[var(--text-primary)]">Mengodekan file WAV...</span>
                <span className="font-mono-tabular text-[var(--accent)]">{progressPct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {extractedAudioUrl && (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Hasil Audio WAV Siap Putar
              </p>
              <audio controls src={extractedAudioUrl} className="w-full" />
            </div>
          )}
        </div>

        <div className="space-y-3">
          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-err-fg)]"
            >
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p
              role="status"
              className="rounded-xl border border-[var(--status-ok-fg)]/25 bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-ok-fg)]"
            >
              {statusMsg}
            </p>
          )}

          <button
            type="button"
            disabled={!meta || isDecoding || isEncoding}
            onClick={handleExtractWav}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {isEncoding ? `Memproses WAV (${progressPct}%)...` : 'Unduh Audio (.wav)'}
          </button>
        </div>
      </SpotlightCard>
    </div>
  );
}
