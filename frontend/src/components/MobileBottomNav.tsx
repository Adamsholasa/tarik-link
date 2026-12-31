import { Download, LayoutGrid, Settings } from 'lucide-react';

import type { ShellRoute } from './AppSidebar';

interface MobileBottomNavProps {
  route: ShellRoute;
  settingsOpen: boolean;
  onNavigateDownloader: () => void;
  onNavigateTools: () => void;
  onOpenSettings: () => void;
}

export function MobileBottomNav({
  route,
  settingsOpen,
  onNavigateDownloader,
  onNavigateTools,
  onOpenSettings,
}: MobileBottomNavProps) {
  const isDownloader = route.kind === 'downloader' && !settingsOpen;
  const isTools = (route.kind === 'tools' || route.kind === 'tool') && !settingsOpen;

  return (
    <nav
      aria-label="Navigasi cepat mobile"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-3 gap-1 px-2 py-1.5">
        <button
          type="button"
          onClick={onNavigateDownloader}
          aria-current={isDownloader ? 'page' : undefined}
          className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
            isDownloader
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Downloader</span>
        </button>

        <button
          type="button"
          onClick={onNavigateTools}
          aria-current={isTools ? 'page' : undefined}
          className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
            isTools
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          <span>Tools</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-expanded={settingsOpen}
          className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
            settingsOpen
              ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          <span>Pengaturan</span>
        </button>
      </div>
    </nav>
  );
}
