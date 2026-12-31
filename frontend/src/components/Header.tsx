import type { MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { Search, Smartphone } from 'lucide-react';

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
  heading?: string;
  subheading?: string;
  scrolled?: boolean;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  onOpenCommandPalette?: () => void;
  onToggleTheme: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpenSettings: () => void;
  onRefreshHealth: () => void;
}

export function Header({
  connection,
  theme,
  heading = 'Universal Link Downloader',
  subheading = 'Analisis tautan dan unduh media publik dari satu layar',
  scrolled = false,
  canInstallPwa = false,
  onInstallPwa,
  onOpenCommandPalette,
  onToggleTheme,
  onOpenSettings,
  onRefreshHealth,
}: HeaderProps) {
  const isOnline = connection.status === 'online';
  const isChecking = connection.status === 'checking';
  const isUnconfigured = connection.status === 'unconfigured';

  const statusBg = isOnline
    ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
    : isChecking
      ? 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
      : isUnconfigured
        ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]'
        : 'bg-[var(--status-err-bg)] text-[var(--status-err-fg)]';

  const statusLabel = isOnline
    ? `Online${connection.health.ytdlp_version ? ` · yt-dlp ${connection.health.ytdlp_version}` : ''}`
    : isChecking
      ? 'Memeriksa server...'
      : isUnconfigured
        ? 'Belum terhubung'
        : 'Offline';

  return (
    <header
      className={`sticky top-0 z-20 border-b border-[var(--border-soft)] transition-all duration-200 ${
        scrolled ? 'liquid-glass' : 'bg-[var(--bg-ground)]'
      }`}
    >
      <div
        className={`mx-auto flex w-full max-w-5xl items-center justify-between gap-2.5 px-4 transition-[padding] duration-200 sm:px-6 ${
          scrolled ? 'py-2' : 'py-3'
        }`}
      >
        <div className="min-w-0">
          <h1
            className={`type-title truncate font-bold tracking-tight text-[var(--text-primary)] transition-transform duration-200 ${
              scrolled ? 'origin-left scale-[0.96]' : 'scale-100'
            }`}
          >
            {heading}
          </h1>
          {!scrolled && (
            <p className="hidden text-xs text-[var(--text-secondary)] sm:block">
              {subheading}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onOpenCommandPalette && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Buka pencarian cepat (Ctrl+K)"
              title="Pencarian cepat (Ctrl+K)"
              className="inline-flex h-[44px] items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:text-[var(--text-primary)]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline font-mono-tabular">Ctrl+K</span>
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="button"
            onClick={isOnline ? onRefreshHealth : onOpenSettings}
            title={isOnline ? 'Ketuk untuk cek ulang status backend' : 'Buka Pengaturan backend'}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-transparent px-3 text-xs font-semibold transition-colors hover:border-[var(--border-default)] ${statusBg}`}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              {isOnline && (
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[var(--status-ok-fg)]" />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                  isOnline
                    ? 'bg-[var(--status-ok-fg)]'
                    : isChecking
                      ? 'bg-[var(--text-secondary)]'
                      : isUnconfigured
                        ? 'bg-[var(--status-warn-fg)]'
                        : 'bg-[var(--status-err-fg)]'
                }`}
              />
            </span>
            <span className="max-w-[110px] truncate font-mono-tabular sm:max-w-[210px]">
              {statusLabel}
            </span>
          </motion.button>

          {canInstallPwa && onInstallPwa && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              type="button"
              onClick={onInstallPwa}
              aria-label="Instal Aplikasi ke Perangkat"
              title="Instal App"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span>Instal</span>
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
            title={theme === 'dark' ? 'Tema terang' : 'Tema gelap'}
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]"
          >
            {theme === 'dark' ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="button"
            onClick={onOpenSettings}
            aria-label="Buka Pengaturan"
            title="Pengaturan"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]"
          >
            <SettingsIcon className="h-5 w-5" />
            <span className="hidden sm:inline">Pengaturan</span>
          </motion.button>
        </div>
      </div>
    </header>
  );
}
