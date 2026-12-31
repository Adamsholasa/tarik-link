import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { triggerBlobDownload, triggerDataUrlDownload } from '../utils/browserHelpers';

type QrInputMode = 'text' | 'wifi';
type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

function escapeWifiField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

export default function QrCodeTool() {
  const [inputMode, setInputMode] = useState<QrInputMode>('text');
  const [textPayload, setTextPayload] = useState('https://tarik-link.vercel.app');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiSecurity, setWifiSecurity] = useState<WifiSecurity>('WPA');
  const [fgColor, setFgColor] = useState('#181715');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [exportSize, setExportSize] = useState<256 | 512 | 1024>(512);
  const [qrError, setQrError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const finalPayload = useMemo(() => {
    if (inputMode === 'text') {
      return textPayload.trim();
    }
    const cleanSsid = wifiSsid.trim();
    if (!cleanSsid) {
      return '';
    }
    const escSsid = escapeWifiField(cleanSsid);
    if (wifiSecurity === 'nopass') {
      return `WIFI:T:nopass;S:${escSsid};;`;
    }
    const escPass = escapeWifiField(wifiPassword);
    return `WIFI:T:${wifiSecurity};S:${escSsid};P:${escPass};;`;
  }, [inputMode, textPayload, wifiPassword, wifiSecurity, wifiSsid]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !finalPayload) {
      setQrError(null);
      return;
    }

    let cancelled = false;
    QRCode.toCanvas(
      canvas,
      finalPayload,
      {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: fgColor,
          light: bgColor,
        },
      },
      (err) => {
        if (cancelled) {
          return;
        }
        if (err) {
          setQrError('Teks terlalu panjang untuk dirender sebagai QR Code.');
        } else {
          setQrError(null);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [finalPayload, fgColor, bgColor]);

  const handleDownloadPng = async () => {
    if (!finalPayload) {
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(finalPayload, {
        width: exportSize,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: fgColor, light: bgColor },
      });
      triggerDataUrlDownload(dataUrl, `qrcode-${exportSize}px.png`);
    } catch {
      setQrError('Gagal membuat file PNG QR Code.');
    }
  };

  const handleDownloadSvg = async () => {
    if (!finalPayload) {
      return;
    }
    try {
      const svgString = await QRCode.toString(finalPayload, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: fgColor, light: bgColor },
      });
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      triggerBlobDownload(blob, 'qrcode.svg');
    } catch {
      setQrError('Gagal membuat file SVG QR Code.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <SpotlightCard className="p-4 sm:p-5 lg:col-span-7">
        <div role="tablist" aria-label="Tipe konten QR" className="mb-4 flex gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === 'text'}
            onClick={() => setInputMode('text')}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
              inputMode === 'text'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Teks / URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === 'wifi'}
            onClick={() => setInputMode('wifi')}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
              inputMode === 'wifi'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Koneksi Wi-Fi
          </button>
        </div>

        {inputMode === 'text' ? (
          <div>
            <label
              htmlFor="qr-text-input"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Isi teks atau tautan
            </label>
            <textarea
              id="qr-text-input"
              rows={4}
              value={textPayload}
              onChange={(e) => setTextPayload(e.target.value)}
              placeholder="Tempel URL atau catatan yang ingin dijadikan QR Code..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="qr-wifi-ssid"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Nama Wi-Fi (SSID)
              </label>
              <input
                id="qr-wifi-ssid"
                type="text"
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                placeholder="Contoh: WiFi Ruang Tamu"
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="qr-wifi-sec"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Keamanan
                </label>
                <select
                  id="qr-wifi-sec"
                  value={wifiSecurity}
                  onChange={(e) => setWifiSecurity(e.target.value as WifiSecurity)}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Tanpa Sandi</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="qr-wifi-pass"
                  className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
                >
                  Kata Sandi Wi-Fi
                </label>
                <input
                  id="qr-wifi-pass"
                  type="text"
                  disabled={wifiSecurity === 'nopass'}
                  value={wifiPassword}
                  onChange={(e) => setWifiPassword(e.target.value)}
                  placeholder={wifiSecurity === 'nopass' ? 'Tidak diperlukan' : 'Masukkan sandi'}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)] disabled:opacity-55"
                />
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="qr-fg-color"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Warna Modul
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-1.5">
              <input
                id="qr-fg-color"
                type="color"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                className="h-9 w-11 shrink-0 rounded-lg border-0 bg-transparent p-0"
              />
              <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                {fgColor.toUpperCase()}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="qr-bg-color"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Warna Latar
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-1.5">
              <input
                id="qr-bg-color"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="h-9 w-11 shrink-0 rounded-lg border-0 bg-transparent p-0"
              />
              <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                {bgColor.toUpperCase()}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="qr-size-select"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Ukuran Ekspor
            </label>
            <select
              id="qr-size-select"
              value={exportSize}
              onChange={(e) => setExportSize(Number(e.target.value) as 256 | 512 | 1024)}
              className="min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] pl-3.5 pr-10 text-sm text-[var(--text-primary)]"
            >
              <option value={256}>256 x 256 px</option>
              <option value={512}>512 x 512 px</option>
              <option value={1024}>1024 x 1024 px</option>
            </select>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col items-center p-4 sm:p-5 lg:col-span-5">
        <p className="mb-3 self-start text-sm font-bold text-[var(--text-primary)]">
          Pratinjau QR Code
        </p>

        {qrError ? (
          <div
            role="alert"
            className="w-full rounded-xl border border-[var(--status-err-fg)] bg-[var(--status-err-bg)] p-4 text-sm text-[var(--status-err-fg)]"
          >
            {qrError}
          </div>
        ) : !finalPayload ? (
          <div className="flex h-[280px] w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center text-sm text-[var(--text-secondary)]">
            {inputMode === 'wifi'
              ? 'Masukkan Nama Wi-Fi (SSID) untuk membuat QR Code.'
              : 'Isi teks atau tautan agar pratinjau QR Code muncul.'}
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3">
            <canvas
              ref={canvasRef}
              width={280}
              height={280}
              aria-label="Hasil gambar QR Code"
              className="block h-[240px] w-[240px] rounded-xl sm:h-[260px] sm:w-[260px]"
            />
          </div>
        )}

        <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!finalPayload || Boolean(qrError)}
            onClick={() => void handleDownloadPng()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh PNG</span>
          </button>

          <button
            type="button"
            disabled={!finalPayload || Boolean(qrError)}
            onClick={() => void handleDownloadSvg()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh SVG</span>
          </button>
        </div>
      </SpotlightCard>
    </div>
  );
}
