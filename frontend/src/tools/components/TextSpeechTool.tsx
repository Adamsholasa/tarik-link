import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';

type PlaybackState = 'idle' | 'speaking' | 'paused';

interface VoiceItem {
  voiceURI: string;
  name: string;
  lang: string;
  voiceObj: SpeechSynthesisVoice;
}

const SAMPLE_ID =
  'Selamat datang di SHOLIX. Alat pembaca teks ini membantu Anda mendengarkan naskah pidato, artikel, atau skrip video langsung di browser dengan kecepatan yang dapat disesuaikan.';

const SAMPLE_EN =
  'Welcome to SHOLIX. Use this browser speech tool to rehearse presentations, estimate reading duration, and preview your voice-over script cleanly.';

function formatSecondsAsClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function TextSpeechTool() {
  const isSpeechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [text, setText] = useState(SAMPLE_ID);
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [playback, setPlayback] = useState<PlaybackState>('idle');
  const [speechError, setSpeechError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSpeechSupported) return;

    const loadVoices = () => {
      const rawVoices = window.speechSynthesis.getVoices();
      const sorted = [...rawVoices]
        .sort((a, b) => {
          const score = (lang: string) => {
            const lower = lang.toLowerCase();
            if (lower.startsWith('id')) return 0;
            if (lower.startsWith('en-us')) return 1;
            if (lower.startsWith('en')) return 2;
            return 3;
          };
          const diff = score(a.lang) - score(b.lang);
          return diff !== 0 ? diff : a.name.localeCompare(b.name);
        })
        .map((v) => ({
          voiceURI: v.voiceURI,
          name: v.name,
          lang: v.lang,
          voiceObj: v,
        }));

      setVoices(sorted);
      setSelectedVoiceUri((prev) => {
        if (prev && sorted.some((v) => v.voiceURI === prev)) return prev;
        return sorted[0]?.voiceURI ?? '';
      });
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [isSpeechSupported]);

  const metrics = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.length;
    const normalSec = (words / 140) * 60;
    const adjustedSec = normalSec / Math.max(0.5, rate);
    return {
      words,
      chars,
      normalClock: formatSecondsAsClock(normalSec),
      adjustedClock: formatSecondsAsClock(adjustedSec),
    };
  }, [rate, text]);

  const handlePlayOrPause = () => {
    if (!isSpeechSupported || !text.trim()) return;
    setSpeechError(null);

    if (playback === 'speaking') {
      window.speechSynthesis.pause();
      setPlayback('paused');
      return;
    }

    if (playback === 'paused') {
      window.speechSynthesis.resume();
      setPlayback('speaking');
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const chosen = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (chosen) {
      utterance.voice = chosen.voiceObj;
      utterance.lang = chosen.lang;
    } else {
      utterance.lang = 'id-ID';
    }
    utterance.rate = rate;
    utterance.pitch = pitch;

    utterance.onend = () => setPlayback('idle');
    utterance.onerror = () => {
      setPlayback('idle');
      setSpeechError('Pemutaran suara dibatalkan atau suara sistem belum tersedia.');
    };

    setPlayback('speaking');
    window.speechSynthesis.speak(utterance);
  };

  const handleStop = () => {
    if (!isSpeechSupported) return;
    window.speechSynthesis.cancel();
    setPlayback('idle');
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="space-y-4 p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <label
            htmlFor="tts-text-input"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Naskah atau Teks yang Dibaca
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                handleStop();
                setText(SAMPLE_ID);
              }}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Contoh ID
            </button>
            <button
              type="button"
              onClick={() => {
                handleStop();
                setText(SAMPLE_EN);
              }}
              className="min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Sample EN
            </button>
          </div>
        </div>

        <textarea
          id="tts-text-input"
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tempel skrip voice-over, pidato, atau artikel di sini..."
          className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)]"
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Kata</p>
            <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
              {metrics.words}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Karakter</p>
            <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
              {metrics.chars}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Normal (1.0x)</p>
            <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--text-primary)]">
              {metrics.normalClock}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Saat Ini ({rate.toFixed(1)}x)
            </p>
            <p className="mt-1 text-lg font-bold font-mono-tabular text-[var(--accent)]">
              {metrics.adjustedClock}
            </p>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-5">
          {!isSpeechSupported && (
            <p
              role="status"
              className="rounded-xl border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] p-3.5 text-sm font-medium text-[var(--status-warn-fg)]"
            >
              Browser Anda belum mendukung Web Speech API. Timer estimasi baca tetap berfungsi normal.
            </p>
          )}

          <div>
            <label
              htmlFor="tts-voice-select"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Suara Pembaca (Sistem Perangkat)
            </label>
            <select
              id="tts-voice-select"
              disabled={!isSpeechSupported || voices.length === 0}
              value={selectedVoiceUri}
              onChange={(e) => {
                handleStop();
                setSelectedVoiceUri(e.target.value);
              }}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)] disabled:opacity-55"
            >
              {voices.length === 0 ? (
                <option value="">Suara bawaan browser tidak terdeteksi</option>
              ) : (
                voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="tts-rate" className="font-semibold text-[var(--text-primary)]">
                Kecepatan Bicara
              </label>
              <span className="font-bold font-mono-tabular text-[var(--text-primary)]">
                {rate.toFixed(1)}x
              </span>
            </div>
            <input
              id="tts-rate"
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={rate}
              onChange={(e) => setRate(Number.parseFloat(e.target.value))}
              className="h-2 w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="tts-pitch" className="font-semibold text-[var(--text-primary)]">
                Nada Suara (Pitch)
              </label>
              <span className="font-bold font-mono-tabular text-[var(--text-primary)]">
                {pitch.toFixed(1)}
              </span>
            </div>
            <input
              id="tts-pitch"
              type="range"
              min={0.5}
              max={1.5}
              step={0.1}
              value={pitch}
              onChange={(e) => setPitch(Number.parseFloat(e.target.value))}
              className="h-2 w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="space-y-3">
          {speechError && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--status-err-fg)]"
            >
              {speechError}
            </p>
          )}

          <div className="flex flex-col gap-3">
            <button
              type="button"
              disabled={!isSpeechSupported || !text.trim()}
              onClick={handlePlayOrPause}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              {playback === 'speaking' ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  Jeda Suara
                </>
              ) : playback === 'paused' ? (
                <>
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  Lanjutkan Suara
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Putar Suara
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!isSpeechSupported || playback === 'idle'}
              onClick={handleStop}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              Hentikan
            </button>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
