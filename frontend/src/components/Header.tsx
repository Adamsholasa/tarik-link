import type { HealthResponse, ThemePreference } from '../types/api';
import { MoonIcon, SettingsIcon, SunIcon } from './Icons';

export type BackendConnectionState =
  | { status: 'unconfigured' }
  | { status: 'checking' }
  | { status: 'online'; health: HealthResponse }
  | { status: 'offline'; message: string };

interface HeaderProps {
  connection: BackendConnectionState;
  theme: ThemePreference;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onRefreshHealth: () => void;
}

export function Header({
  connection,
  theme,
  onToggleTheme,
  onOpenSettings,
  onRefreshHealth,
}: HeaderProps) {
  const isOnline = connection.status === 'online';
  const isChecking = connection.status === 'checking';

  const statusBg = isOnline
    ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
    : isChecking
      ? 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
      : 'bg-[var(--status-err-bg)] text-[var(--status-err-fg)]';

  const statusLabel = isOnline
    ? `Online${connection.health.ytdlp_version ? ` · yt-dlp ${connection.health.ytdlp_version}` : ''}`
    : isChecking
      ? 'Memeriksa server...'
      : connection.status === 'unconfigured'
        ? 'URL belum diatur'
        : 'Offline';

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-soft)] bg-[var(--bg-ground)]">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold tracking-tight text-[var(--text-primary)] sm:text-lg">
            Universal Link Downloader
          </h1>
          <p className="hidden text-xs text-[var(--text-secondary)] sm:block">
            Analisis tautan dan unduh media publik dari satu layar
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={isOnline ? onRefreshHealth : onOpenSettings}
            title={isOnline ? 'Ketuk untuk cek ulang status backend' : 'Buka Pengaturan backend'}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-transparent px-3 text-xs font-semibold transition-colors hover:border-[var(--border-default)] active:opacity-80 ${statusBg}`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isOnline
                  ? 'bg-[var(--status-ok-fg)]'
                  : isChecking
                    ? 'bg-[var(--text-secondary)]'
                    : 'bg-[var(--status-err-fg)]'
              }`}
              aria-hidden="true"
            />
            <span className="max-w-[140px] truncate font-mono-tabular sm:max-w-[220px]">
              {statusLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
            title={theme === 'dark' ? 'Tema terang' : 'Tema gelap'}
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
          >
            {theme === 'dark' ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Buka Pengaturan"
            title="Pengaturan"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
          >
            <SettingsIcon className="h-5 w-5" />
            <span className="hidden sm:inline">Pengaturan</span>
          </button>
        </div>
      </div>
    </header>
  );
}
