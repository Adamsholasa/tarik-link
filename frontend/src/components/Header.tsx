import type { MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { Search } from 'lucide-react';

import type { HealthResponse, ThemePreference } from '../types/api';
import { MoonIcon, SunIcon } from './Icons';
import { SholixLogo } from './SholixLogo';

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
  heading = 'Downloader',
  subheading = 'All your tools. One place.',
  scrolled = false,
  onOpenCommandPalette,
  onToggleTheme,
  onOpenSettings,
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
      className={`sticky top-0 z-30 border-b border-[var(--border-soft)] transition-all duration-200 ${
        scrolled
          ? 'bg-[var(--bg-ground)]/95 shadow-xs backdrop-blur-md'
          : 'bg-[var(--bg-ground)]'
      }`}
    >
      <div
        className={`mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-2.5 transition-[padding] duration-200 sm:px-6 ${
          scrolled ? 'lg:py-2.5' : 'lg:py-3.5'
        }`}
      >
        <div className="flex min-w-0 shrink-0 items-center gap-2.5 py-0.5 lg:shrink">
          <span className="inline-flex shrink-0 lg:hidden">
            <SholixLogo variant="horizontal" size="sm" />
          </span>

          <div className="min-w-0">
            <h1
              className={`truncate text-sm font-bold tracking-tight text-[var(--text-primary)] transition-transform duration-200 sm:text-base ${
                scrolled ? 'origin-left scale-[0.97]' : 'scale-100'
              }`}
            >
              <span className="hidden lg:inline">{heading}</span>
              <span className="sr-only lg:hidden">SHOLIX {heading}</span>
            </h1>
            <p
              className={`hidden truncate text-xs text-[var(--text-secondary)] transition-opacity duration-200 lg:block ${
                scrolled ? 'opacity-85' : 'opacity-100'
              }`}
            >
              {subheading}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            type="button"
            onClick={onOpenSettings}
            aria-label={`Status backend: ${statusLabel}. Ketuk untuk buka Pengaturan`}
            title={`Status: ${statusLabel} (klik untuk Pengaturan)`}
            className={`inline-flex h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-transparent px-2.5 text-xs font-semibold transition-colors hover:border-[var(--border-default)] sm:px-3 ${statusBg}`}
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
                      ? 'bg-[var(--status-warn-fg)]'
                      : isUnconfigured
                        ? 'bg-[var(--status-warn-fg)]'
                        : 'bg-[var(--status-err-fg)]'
                }`}
              />
            </span>
            <span className="hidden max-w-[210px] truncate font-mono-tabular sm:inline">
              {statusLabel}
            </span>
          </motion.button>

          {onOpenCommandPalette && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Buka pencarian cepat (Ctrl+K)"
              title="Pencarian cepat (Ctrl+K)"
              className="inline-flex h-[44px] w-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:text-[var(--text-primary)] sm:w-auto sm:px-3"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline font-mono-tabular">Ctrl+K</span>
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
        </div>
      </div>
    </header>
  );
}
