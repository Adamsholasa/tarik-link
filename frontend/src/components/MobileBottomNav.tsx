import { motion } from 'framer-motion';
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

  const items = [
    {
      id: 'downloader',
      label: 'Downloader',
      active: isDownloader,
      icon: Download,
      onClick: onNavigateDownloader,
      ariaCurrent: isDownloader ? ('page' as const) : undefined,
      ariaExpanded: undefined,
    },
    {
      id: 'tools',
      label: 'Tools',
      active: isTools,
      icon: LayoutGrid,
      onClick: onNavigateTools,
      ariaCurrent: isTools ? ('page' as const) : undefined,
      ariaExpanded: undefined,
    },
    {
      id: 'settings',
      label: 'Pengaturan',
      active: settingsOpen,
      icon: Settings,
      onClick: onOpenSettings,
      ariaCurrent: undefined,
      ariaExpanded: settingsOpen,
    },
  ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:hidden">
      <nav
        aria-label="Navigasi cepat mobile"
        className="pointer-events-auto liquid-glass grid w-full max-w-[356px] grid-cols-3 gap-1 rounded-full border border-[var(--border-default)] p-1.5"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={item.onClick}
              aria-current={item.ariaCurrent}
              aria-expanded={item.ariaExpanded}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[11px] font-semibold transition-colors ${
                item.active
                  ? 'text-[var(--accent-ink)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.active && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[var(--accent)]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-[1] h-4 w-4" aria-hidden="true" />
              <span className="relative z-[1]">{item.label}</span>
            </motion.button>
          );
        })}
      </nav>
    </div>
  );
}
