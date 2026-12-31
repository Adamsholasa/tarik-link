import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Mic,
  Plus,
  Search,
  Square,
  Star,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, triggerBlobDownload } from '../utils/browserHelpers';

type SpeechLang = 'id-ID' | 'en-US';

interface SpeakerInfo {
  id: string;
  name: string;
  badgeBg: string;
  badgeText: string;
}

interface TranscriptSegment {
  id: string;
  timestampSec: number;
  speakerId: string;
  speakerName: string;
  text: string;
  important: boolean;
}

interface PersistedMeetingState {
  speakers: SpeakerInfo[];
  segments: TranscriptSegment[];
}

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const STORAGE_KEY = 'sholix_meeting_transcript_v1';
const HOLD_RESET_MS = 1200;

const DEFAULT_SPEAKERS: SpeakerInfo[] = [
  { id: 'sp-1', name: 'Peserta 1', badgeBg: 'bg-[#623CEA]/15 border-[#623CEA]/40', badgeText: 'text-[#623CEA] dark:text-[#C5B3FF]' },
  { id: 'sp-2', name: 'Peserta 2', badgeBg: 'bg-[#15803D]/15 border-[#15803D]/40', badgeText: 'text-[#15803D] dark:text-[#86EFAC]' },
  { id: 'sp-3', name: 'Peserta 3', badgeBg: 'bg-[#C2410C]/15 border-[#C2410C]/40', badgeText: 'text-[#C2410C] dark:text-[#FDBA74]' },
  { id: 'sp-4', name: 'Peserta 4', badgeBg: 'bg-[#1D4ED8]/15 border-[#1D4ED8]/40', badgeText: 'text-[#1D4ED8] dark:text-[#93C5FD]' },
];

function formatClockMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function loadMeetingState(): PersistedMeetingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { speakers: DEFAULT_SPEAKERS, segments: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedMeetingState>;
    const validSpeakers =
      Array.isArray(parsed.speakers) && parsed.speakers.length >= 2 && parsed.speakers.length <= 4
        ? parsed.speakers
        : DEFAULT_SPEAKERS;
    const validSegments = Array.isArray(parsed.segments) ? parsed.segments : [];
    return { speakers: validSpeakers, segments: validSegments };
  } catch {
    return { speakers: DEFAULT_SPEAKERS, segments: [] };
  }
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export default function MeetingTranscriberTool() {
  const speechCtor = useMemo(() => getSpeechRecognitionCtor(), []);
  const initialState = useMemo(() => loadMeetingState(), []);

  const [speakers, setSpeakers] = useState<SpeakerInfo[]>(initialState.speakers);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string>(initialState.speakers[0]?.id ?? 'sp-1');
  const [segments, setSegments] = useState<TranscriptSegment[]>(initialState.segments);
  const [lang, setLang] = useState<SpeechLang>('id-ID');

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyImportant, setOnlyImportant] = useState(false);

  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedAudioExt, setRecordedAudioExt] = useState<string>('webm');
  const [copiedAll, setCopiedAll] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hold-to-Confirm 1.2s reset
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHoldingReset, setIsHoldingReset] = useState(false);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);

  const isRecordingRef = useRef(false);
  const elapsedSecRef = useRef(0);
  const activeSpeakerRef = useRef<SpeakerInfo>(speakers[0]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const waveformRafRef = useRef<number | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordedBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    const active = speakers.find((s) => s.id === activeSpeakerId) ?? speakers[0];
    if (active) {
      activeSpeakerRef.current = active;
      if (active.id !== activeSpeakerId) {
        setActiveSpeakerId(active.id);
      }
    }
  }, [activeSpeakerId, speakers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ speakers, segments }));
    } catch {
      // Ignore storage quota errors safely.
    }
  }, [segments, speakers]);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  // Shortcut keys 1..4 to switch active speaker when focus is not inside form fields
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const num = Number.parseInt(event.key, 10);
      if (num >= 1 && num <= speakers.length) {
        const chosen = speakers[num - 1];
        if (chosen) {
          setActiveSpeakerId(chosen.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [speakers]);

  // Elapsed recording timer
  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        elapsedSecRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const stopRecordingResources = useCallback(() => {
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimText('');

    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore recorder stop errors.
      }
    }

    if (waveformRafRef.current !== null) {
      window.cancelAnimationFrame(waveformRafRef.current);
      waveformRafRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopRecordingResources();
  }, [stopRecordingResources]);

  const appendSegment = useCallback((rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const spk = activeSpeakerRef.current;
    setSegments((prev) => [
      ...prev,
      {
        id: `seg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timestampSec: elapsedSecRef.current,
        speakerId: spk.id,
        speakerName: spk.name,
        text: clean,
        important: false,
      },
    ]);
  }, []);

  const startWaveformVisualizer = (stream: MediaStream) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      if (!isRecordingRef.current) return;
      const canvas = waveformCanvasRef.current;
      if (canvas) {
        const g = canvas.getContext('2d');
        if (g) {
          analyser.getByteFrequencyData(dataArray);
          const w = canvas.width;
          const h = canvas.height;
          g.clearRect(0, 0, w, h);

          const bars = 28;
          const step = Math.max(1, Math.floor(dataArray.length / bars));
          const gap = 3;
          const barW = Math.max(3, (w - gap * (bars - 1)) / bars);
          const accent =
            getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#623cea';
          g.fillStyle = accent;

          for (let i = 0; i < bars; i += 1) {
            const val = dataArray[i * step] / 255;
            const barH = Math.max(4, val * (h - 6));
            const x = i * (barW + gap);
            const y = (h - barH) / 2;
            g.fillRect(x, y, barW, barH);
          }
        }
      }
      waveformRafRef.current = window.requestAnimationFrame(draw);
    };
    waveformRafRef.current = window.requestAnimationFrame(draw);
  };

  const startSpeechLayer = (selectedLang: SpeechLang) => {
    if (!speechCtor) return;
    const rec = new speechCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = selectedLang;

    rec.onresult = (event: BrowserSpeechRecognitionEvent) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const phrase = result[0]?.transcript ?? '';
        if (result.isFinal) {
          appendSegment(phrase);
        } else {
          interim += phrase;
        }
      }
      setInterimText(interim.trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setErrorMsg('Izin Speech Recognition ditolak browser. Perekaman audio tetap berjalan.');
        recognitionRef.current = null;
      }
    };

    rec.onend = () => {
      setInterimText('');
      if (!isRecordingRef.current) return;
      restartTimerRef.current = window.setTimeout(() => {
        if (!isRecordingRef.current) return;
        try {
          rec.start();
        } catch {
          // Ignore transient start collision.
        }
      }, 150);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      // Safe fallback to MediaRecorder + manual timestamped notes.
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setErrorMsg('Browser atau konteks saat ini tidak mendukung akses mikrofon.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const chosenMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
          : '';

      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordedBlobRef.current = null;
      setRecordedAudioUrl(null);
      setRecordedAudioExt(chosenMime.includes('mp4') ? 'm4a' : 'webm');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (audioChunksRef.current.length > 0) {
          const blob = new Blob(audioChunksRef.current, {
            type: chosenMime || 'audio/webm',
          });
          recordedBlobRef.current = blob;
          setRecordedAudioUrl(URL.createObjectURL(blob));
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);

      isRecordingRef.current = true;
      setIsRecording(true);
      setElapsedSec(0);
      elapsedSecRef.current = 0;

      startWaveformVisualizer(stream);
      startSpeechLayer(lang);

      if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch {
          // Wake lock optional.
        }
      }

      setStatusMsg('Rekaman aktif. Gunakan tombol 1-4 untuk berganti pembicara dengan cepat.');
    } catch {
      stopRecordingResources();
      setErrorMsg('Gagal mengakses mikrofon. Pastikan izin mikrofon diaktifkan di browser.');
    }
  };

  const handleStopRecording = () => {
    stopRecordingResources();
    setStatusMsg('Rekaman selesai. Anda bisa memutar audio atau mengekspor notulensi.');
  };

  const handleSpeakerNameChange = (id: string, name: string) => {
    setSpeakers((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  const handleAddSpeakerSlot = () => {
    if (speakers.length >= 4) return;
    const nextSlot = DEFAULT_SPEAKERS[speakers.length];
    if (!nextSlot) return;
    setSpeakers((prev) => [...prev, { ...nextSlot }]);
  };

  const handleRemoveLastSpeaker = () => {
    if (speakers.length <= 2) return;
    setSpeakers((prev) => prev.slice(0, prev.length - 1));
  };

  const handleAddManualNote = () => {
    if (!manualInput.trim()) return;
    appendSegment(manualInput);
    setManualInput('');
  };

  const toggleImportant = (id: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === id ? { ...seg, important: !seg.important } : seg)),
    );
  };

  const deleteSegment = (id: string) => {
    setSegments((prev) => prev.filter((seg) => seg.id !== id));
    if (editingSegId === id) {
      setEditingSegId(null);
    }
  };

  const saveEditSegment = () => {
    if (!editingSegId) return;
    const trimmed = editingText.trim();
    if (trimmed) {
      setSegments((prev) =>
        prev.map((seg) => (seg.id === editingSegId ? { ...seg, text: trimmed } : seg)),
      );
    }
    setEditingSegId(null);
    setEditingText('');
  };

  // Hold-to-Confirm 1.2s Reset
  const stopHoldReset = useCallback((reset: boolean) => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHoldingReset(false);
    if (reset) setHoldProgress(0);
  }, []);

  useEffect(() => {
    return () => stopHoldReset(true);
  }, [stopHoldReset]);

  const startHoldReset = () => {
    if ((segments.length === 0 && !recordedAudioUrl) || isHoldingReset) return;
    setIsHoldingReset(true);
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      const ratio = Math.min(1, (now - holdStartRef.current) / HOLD_RESET_MS);
      setHoldProgress(ratio);
      if (ratio >= 1) {
        stopHoldReset(false);
        setHoldProgress(0);
        setSegments([]);
        setRecordedAudioUrl(null);
        recordedBlobRef.current = null;
        setElapsedSec(0);
        elapsedSecRef.current = 0;
        setStatusMsg('Sesi transkrip rapat berhasil dibersihkan.');
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(step);
    };
    holdRafRef.current = window.requestAnimationFrame(step);
  };

  const handleHoldKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      startHoldReset();
    }
  };

  const handleHoldKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stopHoldReset(true);
    }
  };

  const filteredSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return segments.filter((seg) => {
      if (onlyImportant && !seg.important) return false;
      if (!q) return true;
      return (
        seg.text.toLowerCase().includes(q) ||
        seg.speakerName.toLowerCase().includes(q)
      );
    });
  }, [onlyImportant, searchQuery, segments]);

  const buildPlainTranscript = (): string =>
    segments
      .map(
        (seg) =>
          `[${formatClockMmSs(seg.timestampSec)}] ${seg.speakerName}: ${seg.text}${seg.important ? ' [PENTING]' : ''}`,
      )
      .join('\n');

  const buildMarkdownTranscript = (): string => {
    const importantList = segments.filter((s) => s.important);
    const lines = [
      '# Notulensi & Transkrip Rapat',
      '',
      `Tanggal: ${new Date().toLocaleString('id-ID')}`,
      `Peserta: ${speakers.map((s) => s.name).join(', ')}`,
      '',
    ];
    if (importantList.length > 0) {
      lines.push('## Poin Penting / Keputusan', '');
      importantList.forEach((s) => {
        lines.push(`- **[${formatClockMmSs(s.timestampSec)}] ${s.speakerName}:** ${s.text}`);
      });
      lines.push('');
    }
    lines.push('## Transkrip Lengkap', '');
    segments.forEach((s) => {
      lines.push(`- \`[${formatClockMmSs(s.timestampSec)}]\` **${s.speakerName}:** ${s.text}`);
    });
    return lines.join('\n');
  };

  const handleCopyAll = async () => {
    if (segments.length === 0) return;
    const ok = await copyPlainText(buildPlainTranscript());
    if (ok) {
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1800);
    }
  };

  const handleDownloadTxt = () => {
    if (segments.length === 0) return;
    triggerBlobDownload(
      new Blob([buildPlainTranscript()], { type: 'text/plain;charset=utf-8' }),
      'transkrip-rapat.txt',
    );
  };

  const handleDownloadMd = () => {
    if (segments.length === 0) return;
    triggerBlobDownload(
      new Blob([buildMarkdownTranscript()], { type: 'text/markdown;charset=utf-8' }),
      'notulensi-rapat.md',
    );
  };

  const handleDownloadAudio = () => {
    if (!recordedBlobRef.current) return;
    triggerBlobDownload(recordedBlobRef.current, `rekaman-rapat.${recordedAudioExt}`);
  };

  const speakerStyleMap = useMemo(() => {
    const map = new Map<string, SpeakerInfo>();
    speakers.forEach((s) => map.set(s.id, s));
    return map;
  }, [speakers]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-5">
          {!speechCtor && (
            <p
              role="status"
              className="rounded-xl border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-warn-fg)]"
            >
              Browser ini belum mendukung Web Speech API otomatis. Perekam audio penuh dan catatan manual bertimestamp tetap berfungsi penuh.
            </p>
          )}

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Status Perekam
                </p>
                <p className="mt-1 text-2xl font-extrabold font-mono-tabular text-[var(--text-primary)]">
                  {formatClockMmSs(elapsedSec)}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  isRecording
                    ? 'bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {isRecording ? 'Sedang Merekam' : 'Siap Rekam'}
              </span>
            </div>

            <canvas
              ref={waveformCanvasRef}
              width={320}
              height={48}
              aria-label="Visualisasi level suara mikrofon"
              className="h-12 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="meeting-lang-select"
                  className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Bahasa Transkrip
                </label>
                <select
                  id="meeting-lang-select"
                  disabled={isRecording}
                  value={lang}
                  onChange={(e) => setLang(e.target.value as SpeechLang)}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-3.5 pr-10 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-55"
                >
                  <option value="id-ID">Bahasa Indonesia (id-ID)</option>
                  <option value="en-US">English (en-US)</option>
                </select>
              </div>

              <div className="flex items-end">
                {isRecording ? (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--status-err-fg)] px-4 text-sm font-bold text-white transition-opacity hover:opacity-90"
                  >
                    <Square className="h-4 w-4" aria-hidden="true" />
                    Selesai Rekam
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    Mulai Rekam
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Pembicara Rapat ({speakers.length}/4)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={speakers.length <= 2}
                  onClick={handleRemoveLastSpeaker}
                  aria-label="Kurangi slot peserta"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                >
                  <UserMinus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={speakers.length >= 4}
                  onClick={handleAddSpeakerSlot}
                  aria-label="Tambah slot peserta"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {speakers.map((sp, idx) => (
                <div key={sp.id} className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-extrabold font-mono-tabular text-[var(--text-primary)]">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    aria-label={`Nama peserta ${idx + 1}`}
                    value={sp.name}
                    onChange={(e) => handleSpeakerNameChange(sp.id, e.target.value)}
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)]"
                  />
                </div>
              ))}
            </div>
          </div>

          {recordedAudioUrl && (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-3">
              <p className="text-xs font-bold text-[var(--text-primary)]">Audio Rekaman Rapat</p>
              <audio controls src={recordedAudioUrl} className="w-full" />
              <button
                type="button"
                onClick={handleDownloadAudio}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh Audio Rekaman (.{recordedAudioExt})
              </button>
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
            disabled={segments.length === 0 && !recordedAudioUrl}
            onPointerDown={startHoldReset}
            onPointerUp={() => stopHoldReset(true)}
            onPointerLeave={() => stopHoldReset(true)}
            onPointerCancel={() => stopHoldReset(true)}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={handleHoldKeyDown}
            onKeyUp={handleHoldKeyUp}
            aria-label="Tahan 1,2 detik untuk mereset sesi transkrip rapat"
            className="relative inline-flex min-h-[46px] w-full select-none items-center justify-center gap-2 overflow-hidden rounded-xl border border-[var(--status-err-fg)]/45 bg-[var(--bg-ground)] px-4 text-xs font-bold text-[var(--status-err-fg)] disabled:opacity-45"
          >
            <span
              aria-hidden="true"
              style={{
                transform: `scaleX(${holdProgress})`,
                transition: isHoldingReset ? 'none' : 'transform 200ms ease-out',
              }}
              className="pointer-events-none absolute inset-0 origin-left bg-[var(--status-err-bg)]"
            />
            <Trash2 className="relative z-[1] h-4 w-4" aria-hidden="true" />
            <span className="relative z-[1]">
              {isHoldingReset ? 'Tahan 1.2 detik...' : 'Reset Sesi (Tahan 1.2s)'}
            </span>
          </button>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-7">
        <div className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Pembicara Aktif (Shortcut 1-{speakers.length})
              </p>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Aktif: <strong className="text-[var(--text-primary)]">{activeSpeakerRef.current?.name}</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {speakers.map((sp, idx) => {
                const active = sp.id === activeSpeakerId;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveSpeakerId(sp.id)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span className="font-mono-tabular opacity-80">{idx + 1}.</span>
                    <span className="truncate">{sp.name || `Peserta ${idx + 1}`}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="meeting-manual-note-input"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddManualNote();
                }
              }}
              placeholder={`Ketik catatan atau kutipan ${activeSpeakerRef.current?.name || 'pembicara'} [${formatClockMmSs(elapsedSec)}]...`}
              className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
            <button
              type="button"
              disabled={!manualInput.trim()}
              onClick={handleAddManualNote}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat Segmen
            </button>
          </div>

          {interimText && (
            <p className="rounded-xl border border-[var(--accent)]/35 bg-[var(--bg-subtle)] px-3.5 py-2 text-xs italic text-[var(--text-primary)]">
              [{formatClockMmSs(elapsedSec)}] {activeSpeakerRef.current?.name}: {interimText}...
            </p>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari kata di transkrip"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kata di transkrip..."
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-9 pr-3.5 text-xs text-[var(--text-primary)]"
              />
            </div>

            <button
              type="button"
              aria-pressed={onlyImportant}
              onClick={() => setOnlyImportant((prev) => !prev)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                onlyImportant
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Star className="h-4 w-4" aria-hidden="true" />
              Poin Penting
            </button>
          </div>

          <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
            {filteredSegments.length === 0 ? (
              <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-5 text-center text-xs text-[var(--text-secondary)]">
                {segments.length === 0
                  ? 'Belum ada segmen transkrip. Klik Mulai Rekam atau tambahkan catatan manual bertimestamp.'
                  : 'Tidak ada segmen yang cocok dengan pencarian Anda.'}
              </div>
            ) : (
              filteredSegments.map((seg) => {
                const badge = speakerStyleMap.get(seg.speakerId) ?? DEFAULT_SPEAKERS[0];
                const isEditing = editingSegId === seg.id;
                return (
                  <div
                    key={seg.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      seg.important
                        ? 'border-[var(--accent)]/50 bg-[var(--bg-subtle)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-ground)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-bold font-mono-tabular text-[var(--text-secondary)]">
                          [{formatClockMmSs(seg.timestampSec)}]
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold ${badge.badgeBg} ${badge.badgeText}`}
                        >
                          {seg.speakerName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-pressed={seg.important}
                          aria-label="Tandai poin penting"
                          onClick={() => toggleImportant(seg.id)}
                          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border bg-[var(--bg-surface)] ${
                            seg.important
                              ? 'border-[var(--accent)] text-[var(--accent)]'
                              : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <Star className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Edit segmen transkrip"
                          onClick={() => {
                            setEditingSegId(seg.id);
                            setEditingText(seg.text);
                          }}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Hapus segmen transkrip"
                          onClick={() => deleteSegment(seg.id)}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--status-err-fg)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-sm text-[var(--text-primary)]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={saveEditSegment}
                            className="min-h-[44px] rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)]"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSegId(null)}
                            className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm leading-relaxed text-[var(--text-primary)]">{seg.text}</p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border-soft)] pt-4 sm:grid-cols-3">
          <button
            type="button"
            disabled={segments.length === 0}
            onClick={handleDownloadMd}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh Notulensi (.md)
          </button>

          <button
            type="button"
            disabled={segments.length === 0}
            onClick={handleDownloadTxt}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh Teks (.txt)
          </button>

          <button
            type="button"
            disabled={segments.length === 0}
            onClick={handleCopyAll}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            {copiedAll ? (
              <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedAll ? 'Transkrip Tersalin!' : 'Salin Semua Transkrip'}
          </button>
        </div>
      </SpotlightCard>
    </div>
  );
}
