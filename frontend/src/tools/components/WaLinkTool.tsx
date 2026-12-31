import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, MessageCircle } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, triggerDataUrlDownload } from '../utils/browserHelpers';

const QUICK_PRESETS = [
  {
    id: 'order',
    label: 'Order Produk',
    text: 'Halo, saya ingin memesan produk ini. Apakah stoknya masih tersedia?',
  },
  {
    id: 'service',
    label: 'Tanya Layanan',
    text: 'Halo, saya tertarik dengan layanan Anda dan ingin berkonsultasi sebentar.',
  },
  {
    id: 'payment',
    label: 'Konfirmasi Pembayaran',
    text: 'Halo, saya sudah melakukan transfer pembayaran. Berikut detail pesanannya:',
  },
] as const;

export function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export default function WaLinkTool() {
  const [phoneInput, setPhoneInput] = useState('0812-3456-7890');
  const [message, setMessage] = useState<string>(QUICK_PRESETS[0].text);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const normalizedPhone = useMemo(() => normalizeWaPhone(phoneInput), [phoneInput]);
  const isPhoneValid = normalizedPhone.length >= 8 && normalizedPhone.length <= 15;

  const waUrl = useMemo(() => {
    if (!isPhoneValid) return '';
    const trimmed = message.trim();
    if (!trimmed) {
      return `https://wa.me/${normalizedPhone}`;
    }
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(trimmed)}`;
  }, [isPhoneValid, message, normalizedPhone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !waUrl) {
      setQrError(null);
      return;
    }

    let cancelled = false;
    QRCode.toCanvas(
      canvas,
      waUrl,
      {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#171827',
          light: '#FFFFFF',
        },
      },
      (err) => {
        if (cancelled) return;
        setQrError(err ? 'Link terlalu panjang untuk dirender ke QR Code.' : null);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [waUrl]);

  const handleCopyLink = async () => {
    if (!waUrl) return;
    const ok = await copyPlainText(waUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleDownloadQr = async () => {
    if (!waUrl) return;
    try {
      const dataUrl = await QRCode.toDataURL(waUrl, {
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#171827', light: '#FFFFFF' },
      });
      triggerDataUrlDownload(dataUrl, `wa-${normalizedPhone}.png`);
    } catch {
      setQrError('Gagal mengunduh gambar QR Code.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="space-y-5 p-5 sm:p-6 lg:col-span-7">
        <div>
          <label
            htmlFor="wa-phone-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Nomor WhatsApp Tujuan
          </label>
          <input
            id="wa-phone-input"
            type="tel"
            inputMode="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="Contoh: 0812-3456-7890 atau +62812..."
            className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)]">
              Otomatis dinormalisasi ke format internasional (`628...`).
            </span>
            {normalizedPhone ? (
              <span
                className={`rounded-lg px-2.5 py-1 font-semibold font-mono-tabular ${
                  isPhoneValid
                    ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
                    : 'bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
                }`}
              >
                {isPhoneValid ? `Valid: +${normalizedPhone}` : 'Nomor minimal 8 digit'}
              </span>
            ) : null}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-sm font-semibold text-[var(--text-primary)]">Preset Pesan Cepat</p>
          <div className="flex flex-wrap gap-2.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setMessage(preset.text)}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors sm:text-sm ${
                  message === preset.text
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="wa-message-input"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Pesan Pembuka Otomatis
          </label>
          <textarea
            id="wa-message-input"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tulis isi pesan yang otomatis muncul di kolom chat pembeli..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
            Pratinjau Gelembung Chat
          </p>
          <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-sm border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kepada +{normalizedPhone || '...'}</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm text-[var(--text-primary)]">
              {message.trim() || '(Tanpa pesan pembuka)'}
            </p>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-5">
            {waUrl ? (
              <div className="rounded-xl bg-white p-3 shadow-xs">
                <canvas
                  ref={canvasRef}
                  aria-label="QR Code tautan WhatsApp"
                  className="block h-[200px] w-[200px]"
                />
              </div>
            ) : (
              <div className="flex h-[224px] w-full items-center justify-center text-center text-sm text-[var(--text-secondary)]">
                Masukkan nomor WhatsApp yang valid untuk membuat link dan QR Code.
              </div>
            )}
            {qrError && (
              <p role="alert" className="mt-3 text-xs font-medium text-[var(--status-err-fg)]">
                {qrError}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5">
            <p className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
              Link WhatsApp Siap Pakai
            </p>
            <p className="break-all text-xs font-mono-tabular text-[var(--text-primary)]">
              {waUrl || 'https://wa.me/...'}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Buka di WhatsApp
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] opacity-45"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Buka di WhatsApp
            </button>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!waUrl}
              onClick={handleCopyLink}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedLink ? 'Tersalin!' : 'Salin Link'}
            </button>

            <button
              type="button"
              disabled={!waUrl}
              onClick={handleDownloadQr}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Unduh QR PNG
            </button>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
