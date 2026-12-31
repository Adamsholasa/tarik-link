import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, LayoutGrid, Link2, Moon, Search, Settings, Sun } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { TOOL_REGISTRY, getCategoryLabel } from '../tools/registry';
import type { ThemePreference } from '../types/api';

interface CommandPaletteProps {
  isOpen: boolean;
  theme: ThemePreference;
  onClose: () => void;
  onNavigateDownloader: (prefillUrl?: string) => void;
  onNavigateTools: () => void;
  onOpenTool: (toolId: string) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}

interface PaletteAction {
  id: string;
  label: string;
  subtitle: string;
  group: string;
  icon: LucideIcon;
  run: () => void;
}

export function CommandPalette({
  isOpen,
  theme,
  onClose,
  onNavigateDownloader,
  onNavigateTools,
  onOpenTool,
  onOpenSettings,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const list: PaletteAction[] = [];

    if (/^https?:\/\/\S+/i.test(trimmed)) {
      list.push({
        id: 'inspect-url-direct',
        label: 'Buka di Downloader & Isi Tautan',
        subtitle: trimmed,
        group: 'Tautan Terdeteksi',
        icon: Link2,
        run: () => {
          onNavigateDownloader(trimmed);
          onClose();
        },
      });
    }

    const coreActions: PaletteAction[] = [
      {
        id: 'go-downloader',
        label: 'Buka Universal Link Downloader',
        subtitle: 'Kembali ke halaman unduh media & file utama',
        group: 'Navigasi Cepat',
        icon: Download,
        run: () => {
          onNavigateDownloader();
          onClose();
        },
      },
      {
        id: 'go-tools',
        label: `Semua Tools Client-Side (${TOOL_REGISTRY.length})`,
        subtitle: 'Buka katalog lengkap alat bantu browser',
        group: 'Navigasi Cepat',
        icon: LayoutGrid,
        run: () => {
          onNavigateTools();
          onClose();
        },
      },
      {
        id: 'toggle-theme',
        label: theme === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap',
        subtitle: 'Ubah mode tampilan Warm Paper / Deep Charcoal',
        group: 'Tampilan & Sistem',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'open-settings',
        label: 'Buka Pengaturan & Preset',
        subtitle: 'Atur URL backend, kualitas default, atau bersihkan riwayat',
        group: 'Tampilan & Sistem',
        icon: Settings,
        run: () => {
          onClose();
          onOpenSettings();
        },
      },
    ];

    for (const act of coreActions) {
      if (
        !q ||
        act.label.toLowerCase().includes(q) ||
        act.subtitle.toLowerCase().includes(q)
      ) {
        list.push(act);
      }
    }

    for (const tool of TOOL_REGISTRY) {
      const matches =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        getCategoryLabel(tool.category).toLowerCase().includes(q) ||
        tool.keywords.some((kw) => kw.includes(q));

      if (matches) {
        list.push({
          id: `tool-${tool.id}`,
          label: tool.name,
          subtitle: `${getCategoryLabel(tool.category)} · ${tool.description}`,
          group: 'Tools Client-Side',
          icon: tool.icon,
          run: () => {
            onOpenTool(tool.id);
            onClose();
          },
        });
      }
    }

    return list;
  }, [
    onClose,
    onNavigateDownloader,
    onNavigateTools,
    onOpenSettings,
    onOpenTool,
    onToggleTheme,
    query,
    theme,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (actions.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % actions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + actions.length) % actions.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = actions[activeIndex] ?? actions[0];
      target?.run();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.16 } }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-4 pt-[12dvh]"
        >
          <motion.div
            key="cmd-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Palet Perintah Cepat"
            onKeyDown={handleKeyDown}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              y: -8,
              scale: 0.98,
              transition: { duration: 0.12, ease: 'easeIn' },
            }}
            className="flex max-h-[72dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-soft)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
              <label htmlFor="command-palette-input" className="sr-only">
                Ketik nama tool, aksi, atau tempel tautan
              </label>
              <input
                ref={inputRef}
                id="command-palette-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari tool, aksi cepat, atau tempel URL..."
                className="min-h-[44px] min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2.5 font-mono-tabular text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                ESC
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {actions.length === 0 ? (
                <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  Tidak ada tool atau perintah yang cocok dengan "{query}".
                </p>
              ) : (
                <ul role="listbox" aria-label="Daftar perintah cepat" className="space-y-1">
                  {actions.map((item, idx) => {
                    const Icon = item.icon;
                    const selected = idx === activeIndex;
                    return (
                      <li key={item.id} role="option" aria-selected={selected}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={item.run}
                          className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                              : 'border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{item.label}</p>
                            <p className="truncate text-xs text-[var(--text-secondary)]">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="hidden shrink-0 rounded-md border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] sm:inline">
                            {item.group}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
