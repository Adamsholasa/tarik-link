import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Inbox,
  KeyRound,
  Mail,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

import { SpotlightCard, SquashToggle } from '../../components/MotionPrimitives';
import { copyPlainText, triggerDataUrlDownload } from '../utils/browserHelpers';
import {
  clearTempMailSession,
  createTempMailSession,
  deleteMessageById,
  extractOtpCodes,
  fetchInboxMessages,
  fetchMessageDetail,
  loadTempMailSession,
  TempMailRateLimitError,
  type TempMailMessageDetail,
  type TempMailMessageSummary,
  type TempMailSession,
} from '../utils/tempMailApi';

type BodyViewMode = 'text' | 'html';

const HOLD_DURATION_MS = 1200;
const AUTO_REFRESH_INTERVAL_MS = 25000;

function formatRelativeTime(isoString: string): string {
  if (!isoString) return 'Baru saja';
  const timeMs = Date.parse(isoString);
  if (Number.isNaN(timeMs)) return isoString;
  const diffSec = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  return `${Math.floor(diffHour / 24)} hr lalu`;
}

export default function TempMailTool() {
  const [session, setSession] = useState<TempMailSession | null>(() => loadTempMailSession());
  const [customPrefix, setCustomPrefix] = useState('');
  const [messages, setMessages] = useState<TempMailMessageSummary[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<TempMailMessageDetail | null>(null);
  const [bodyMode, setBodyMode] = useState<BodyViewMode>('text');

  const [autoRefresh, setAutoRefresh] = useState(true);
  const [showQr, setShowQr] = useState(false);
  const [rateLimitSec, setRateLimitSec] = useState(0);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOpeningMsg, setIsOpeningMsg] = useState(false);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);

  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedOtp, setCopiedOtp] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [holdProgress, setHoldProgress] = useState(0);
  const [isHoldingReplace, setIsHoldingReplace] = useState(false);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoInitRef = useRef(false);

  const stopHoldReplace = useCallback((reset: boolean) => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHoldingReplace(false);
    if (reset) {
      setHoldProgress(0);
    }
  }, []);

  useEffect(() => {
    return () => stopHoldReplace(true);
  }, [stopHoldReplace]);

  // Countdown timer when Catchmail returns HTTP 429
  useEffect(() => {
    if (rateLimitSec <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitSec]);

  const handleApiError = useCallback((err: unknown, fallbackText: string) => {
    if (err instanceof TempMailRateLimitError) {
      setRateLimitSec(err.retryAfterSec);
      setErrorMsg(null);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallbackText);
  }, []);

  const handleRefreshInbox = useCallback(
    async (activeSession?: TempMailSession) => {
      const target = activeSession ?? session;
      if (!target || rateLimitSec > 0) return;
      setIsRefreshing(true);
      setErrorMsg(null);
      try {
        const nextMsgs = await fetchInboxMessages(target);
        setMessages(nextMsgs);
      } catch (err) {
        handleApiError(err, 'Gagal menyegarkan kotak masuk.');
      } finally {
        setIsRefreshing(false);
      }
    },
    [handleApiError, rateLimitSec, session],
  );

  const handleGenerateAddress = useCallback(
    async (prefix?: string) => {
      setErrorMsg(null);
      setStatusMsg(null);
      const nextSession = createTempMailSession(prefix);
      setSession(nextSession);
      setMessages([]);
      setSelectedDetail(null);
      setBodyMode('text');
      setStatusMsg(`Alamat sementara siap: ${nextSession.address}`);
      await handleRefreshInbox(nextSession);
    },
    [handleRefreshInbox],
  );

  // Auto-initialize once on first visit when no Catchmail session exists
  useEffect(() => {
    if (autoInitRef.current) return;
    autoInitRef.current = true;
    if (session) {
      void handleRefreshInbox(session);
    } else {
      void handleGenerateAddress();
    }
  }, [handleGenerateAddress, handleRefreshInbox, session]);

  // Auto-refresh polling every 25 seconds (respecting Catchmail 20s rate window)
  useEffect(() => {
    if (!session || !autoRefresh || rateLimitSec > 0) return;
    const timer = window.setInterval(() => {
      void handleRefreshInbox(session);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, handleRefreshInbox, rateLimitSec, session]);

  // Render QR code when toggled on
  useEffect(() => {
    const canvas = qrCanvasRef.current;
    if (!showQr || !canvas || !session?.address) return;
    let cancelled = false;
    QRCode.toCanvas(
      canvas,
      session.address,
      {
        width: 184,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#171827', light: '#FFFFFF' },
      },
      () => {
        if (cancelled) return;
      },
    );
    return () => {
      cancelled = true;
    };
  }, [session?.address, showQr]);

  const startHoldReplace = () => {
    if (isHoldingReplace) return;
    setIsHoldingReplace(true);
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      const ratio = Math.min(1, (now - holdStartRef.current) / HOLD_DURATION_MS);
      setHoldProgress(ratio);
      if (ratio >= 1) {
        stopHoldReplace(false);
        setHoldProgress(0);
        void handleGenerateAddress(customPrefix);
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(step);
    };

    holdRafRef.current = window.requestAnimationFrame(step);
  };

  const handleHoldKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      startHoldReplace();
    }
  };

  const handleHoldKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stopHoldReplace(true);
    }
  };

  const handleDeleteSession = () => {
    clearTempMailSession();
    setSession(null);
    setMessages([]);
    setSelectedDetail(null);
    setShowQr(false);
    setRateLimitSec(0);
    setErrorMsg(null);
    setStatusMsg('Sesi email sementara telah dihapus dari perangkat.');
  };

  const handleOpenMessage = async (msgId: string) => {
    if (!session || rateLimitSec > 0) return;
    setIsOpeningMsg(true);
    setErrorMsg(null);
    try {
      const { detail, updatedSession } = await fetchMessageDetail(session, msgId);
      setSession(updatedSession);
      setSelectedDetail(detail);
      setBodyMode('text');
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, seen: true } : m)));
    } catch (err) {
      handleApiError(err, 'Gagal membuka isi email.');
    } finally {
      setIsOpeningMsg(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!session || rateLimitSec > 0) return;
    setDeletingMsgId(msgId);
    setErrorMsg(null);
    try {
      await deleteMessageById(session, msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      if (selectedDetail?.id === msgId) {
        setSelectedDetail(null);
      }
    } catch (err) {
      handleApiError(err, 'Gagal menghapus pesan.');
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleCopyAddress = async () => {
    if (!session?.address) return;
    const ok = await copyPlainText(session.address);
    if (ok) {
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 1800);
    }
  };

  const handleDownloadQr = async () => {
    if (!session?.address) return;
    const dataUrl = await QRCode.toDataURL(session.address, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#171827', light: '#FFFFFF' },
    });
    triggerDataUrlDownload(dataUrl, 'tempmail-qr.png');
  };

  const detectedOtps = useMemo(() => {
    if (!selectedDetail) return [];
    return extractOtpCodes(`${selectedDetail.subject}\n${selectedDetail.text}`);
  }, [selectedDetail]);

  const handleCopyOtp = async (code: string) => {
    const ok = await copyPlainText(code);
    if (ok) {
      setCopiedOtp(code);
      window.setTimeout(() => setCopiedOtp(null), 1800);
    }
  };

  const unreadCount = useMemo(
    () => messages.filter((item) => !item.seen).length,
    [messages],
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Mail className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Alamat Email Aktif
            </span>
            {session ? (
              <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 py-1 text-xs font-semibold font-mono-tabular text-[var(--text-secondary)]">
                @{session.provider}
              </span>
            ) : null}
          </div>

          {session ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-3">
              <p
                className="break-all text-base font-bold font-mono-tabular text-[var(--text-primary)] sm:text-lg"
                data-testid="tempmail-address"
              >
                {session.address}
              </p>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  {copiedAddress ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedAddress ? 'Alamat Tersalin!' : 'Salin Alamat'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowQr((prev) => !prev)}
                  aria-pressed={showQr}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  {showQr ? 'Tutup QR' : 'Tampilkan QR'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                Belum ada sesi email sementara aktif. Klik tombol di bawah untuk langsung membuat alamat @catchmail.io.
              </p>
              <button
                type="button"
                onClick={() => void handleGenerateAddress(customPrefix)}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                Buat Alamat Email Baru
              </button>
            </div>
          )}

          {showQr && session && (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
              <div className="rounded-xl bg-white p-2.5 shadow-xs">
                <canvas
                  ref={qrCanvasRef}
                  aria-label="QR Code alamat email sementara"
                  className="block h-[184px] w-[184px]"
                />
              </div>
              <button
                type="button"
                onClick={handleDownloadQr}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh QR PNG
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-4 py-3">
            <div>
              <p id="tempmail-autorefresh-label" className="text-sm font-semibold text-[var(--text-primary)]">
                Auto-Refresh (25 detik)
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {autoRefresh
                  ? 'Aktif memantau kotak masuk setiap 25 detik.'
                  : 'Nonaktif. Gunakan tombol refresh manual.'}
              </p>
            </div>
            <SquashToggle
              checked={autoRefresh}
              disabled={!session}
              ariaLabelledBy="tempmail-autorefresh-label"
              onToggle={() => setAutoRefresh((prev) => !prev)}
            />
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <div>
              <label
                htmlFor="tempmail-prefix-input"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Prefix Username Kustom (opsional, kosongkan untuk acak)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="tempmail-prefix-input"
                  type="text"
                  value={customPrefix}
                  onChange={(e) => setCustomPrefix(e.target.value)}
                  placeholder="Contoh: proyek.uji"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
                />
                <span className="shrink-0 text-xs font-semibold font-mono-tabular text-[var(--text-secondary)]">
                  @catchmail.io
                </span>
              </div>
            </div>

            {session ? (
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onPointerDown={startHoldReplace}
                  onPointerUp={() => stopHoldReplace(true)}
                  onPointerLeave={() => stopHoldReplace(true)}
                  onPointerCancel={() => stopHoldReplace(true)}
                  onContextMenu={(e) => e.preventDefault()}
                  onKeyDown={handleHoldKeyDown}
                  onKeyUp={handleHoldKeyUp}
                  aria-label="Tahan 1,2 detik untuk mengganti alamat email baru"
                  className="relative inline-flex min-h-[46px] flex-1 select-none items-center justify-center gap-2 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <span
                    aria-hidden="true"
                    style={{
                      transform: `scaleX(${holdProgress})`,
                      transition: isHoldingReplace ? 'none' : 'transform 200ms ease-out',
                    }}
                    className="pointer-events-none absolute inset-0 origin-left bg-[var(--accent)]/20"
                  />
                  <RefreshCw className="relative z-[1] h-4 w-4" aria-hidden="true" />
                  <span className="relative z-[1]">
                    {isHoldingReplace ? 'Tahan 1.2 detik...' : 'Ganti Alamat Baru (Tahan)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDeleteSession}
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[var(--status-err-fg)]/45 bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--status-err-fg)] hover:bg-[var(--status-err-bg)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Hapus Sesi
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="space-y-3">
          {rateLimitSec > 0 && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--status-warn-fg)]/25 bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-warn-fg)]"
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-mono-tabular">
                Permintaan terlalu cepat (HTTP 429). Coba lagi dalam {rateLimitSec} detik.
              </span>
            </div>
          )}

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

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
              <ShieldAlert className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Catatan Privasi & Keamanan</span>
            </div>
            <p>
              Alamat ini bersifat sementara untuk registrasi ringan atau pengujian. Jangan gunakan untuk akun penting, perbankan, atau data sensitif. Layanan didukung oleh{' '}
              <a
                href="https://catchmail.io"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[var(--accent)] underline underline-offset-2"
              >
                catchmail.io
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              .
            </p>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col gap-4 p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-3.5">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Kotak Masuk ({messages.length})
            </h3>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-bold font-mono-tabular text-[var(--accent-ink)]">
                {unreadCount} baru
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!session || isRefreshing || rateLimitSec > 0}
            onClick={() => void handleRefreshInbox()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {rateLimitSec > 0
              ? `Tunggu ${rateLimitSec}d`
              : isRefreshing
                ? 'Menyegarkan...'
                : 'Refresh Manual'}
          </button>
        </div>

        {selectedDetail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Kembali ke Daftar
              </button>

              <button
                type="button"
                disabled={deletingMsgId === selectedDetail.id || rateLimitSec > 0}
                onClick={() => void handleDeleteMessage(selectedDetail.id)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--status-err-fg)]/45 bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--status-err-fg)] hover:bg-[var(--status-err-bg)] disabled:opacity-45"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Hapus Pesan
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-2">
              <h4 className="text-base font-bold text-[var(--text-primary)]">
                {selectedDetail.subject}
              </h4>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>
                  Dari:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {selectedDetail.fromName ? `${selectedDetail.fromName} ` : ''}
                  </strong>
                  &lt;{selectedDetail.fromAddress}&gt;
                </span>
                <span className="font-mono-tabular">
                  {formatRelativeTime(selectedDetail.createdAt)}
                </span>
              </div>
            </div>

            {detectedOtps.length > 0 && (
              <div className="rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-subtle)] p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <KeyRound className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Kode OTP Terdeteksi Otomatis</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {detectedOtps.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => void handleCopyOtp(code)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--bg-surface)] px-3.5 text-sm font-extrabold font-mono-tabular text-[var(--text-primary)] hover:bg-[var(--bg-ground)]"
                    >
                      <span>{code}</span>
                      {copiedOtp === code ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--status-ok-fg)]">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Tersalin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Salin OTP
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedDetail.html ? (
              <div role="tablist" aria-label="Mode tampilan isi email" className="flex gap-2.5">
                <button
                  type="button"
                  role="tab"
                  aria-selected={bodyMode === 'text'}
                  onClick={() => setBodyMode('text')}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                    bodyMode === 'text'
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  Teks Polos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={bodyMode === 'html'}
                  onClick={() => setBodyMode('html')}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                    bodyMode === 'html'
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  Tampilan HTML (Sandbox Aman)
                </button>
              </div>
            ) : null}

            {bodyMode === 'html' && selectedDetail.html ? (
              <iframe
                title={`Konten HTML: ${selectedDetail.subject}`}
                sandbox=""
                srcDoc={selectedDetail.html}
                className="h-[360px] w-full rounded-2xl border border-[var(--border-soft)] bg-white"
              />
            ) : (
              <pre className="max-h-[400px] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 text-sm leading-relaxed text-[var(--text-primary)]">
                {selectedDetail.text || '(Isi pesan kosong)'}
              </pre>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {isOpeningMsg && (
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Memuat isi pesan...
              </p>
            )}

            {messages.length === 0 ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-ground)] p-6 text-center">
                <Inbox className="mb-3 h-8 w-8 text-[var(--text-secondary)]" aria-hidden="true" />
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Kotak masuk masih kosong
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
                  Kirim email verifikasi atau uji ke alamat @catchmail.io di samping. Kotak masuk diperiksa otomatis setiap 25 detik.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {messages.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-stretch gap-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3 transition-colors hover:bg-[var(--bg-subtle)]"
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenMessage(item.id)}
                      className="flex min-h-[44px] min-w-0 flex-1 flex-col items-start justify-center gap-1 text-left"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                          {!item.seen && (
                            <span
                              aria-label="Belum dibaca"
                              className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                            />
                          )}
                          <span className="truncate">
                            {item.fromName ? `${item.fromName} (${item.fromAddress})` : item.fromAddress}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-mono-tabular text-[var(--text-secondary)]">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="w-full truncate text-sm font-bold text-[var(--text-primary)]">
                        {item.subject}
                      </p>
                      {item.intro ? (
                        <p className="w-full truncate text-xs text-[var(--text-secondary)]">
                          {item.intro}
                        </p>
                      ) : null}
                    </button>

                    <button
                      type="button"
                      disabled={deletingMsgId === item.id || rateLimitSec > 0}
                      onClick={() => void handleDeleteMessage(item.id)}
                      aria-label={`Hapus pesan ${item.subject}`}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--status-err-fg)] disabled:opacity-45"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
