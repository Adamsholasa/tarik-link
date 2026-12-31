import type { RefObject } from 'react';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  FileStack,
  LayoutGrid,
  Palette,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Star,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { findToolById, TOOL_CATEGORIES, type ToolCategory } from '../tools/registry';
import { SholixLogo } from './SholixLogo';

export type ShellRoute =
  | { kind: 'downloader' }
  | { kind: 'tools'; category: 'all' | ToolCategory }
  | { kind: 'tool'; toolId: string };

interface AppSidebarProps {
  route: ShellRoute;
  activeToolCategory: ToolCategory | null;
  pinnedToolIds: string[];
  collapsed: boolean;
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onToggleCollapse: () => void;
  onNavigateDownloader: () => void;
  onNavigateTools: (category: 'all' | ToolCategory) => void;
  onOpenTool: (toolId: string) => void;
  onSearchChange: (value: string) => void;
  onOpenSettings: () => void;
}

const CATEGORY_ICONS: Record<ToolCategory, LucideIcon> = {
  maker: SlidersHorizontal,
  pdf: FileStack,
  dev: Palette,
  utility: Calculator,
  islamic: Coins,
};

export function AppSidebar({
  route,
  activeToolCategory,
  pinnedToolIds,
  collapsed,
  searchQuery,
  searchInputRef,
  canInstallPwa,
  onInstallPwa,
  onToggleCollapse,
  onNavigateDownloader,
  onNavigateTools,
  onOpenTool,
  onSearchChange,
  onOpenSettings,
}: AppSidebarProps) {
  const isDownloader = route.kind === 'downloader';
  const isAllTools = route.kind === 'tools' && route.category === 'all';
  const pinnedTools = pinnedToolIds
    .map((id) => findToolById(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <aside
      aria-label="Sidebar navigasi aplikasi"
      className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-[var(--border-soft)] bg-[var(--bg-surface)] transition-[width] duration-200 lg:flex ${
        collapsed ? 'w-[76px]' : 'w-64'
      }`}
    >
      <div
        className={`shrink-0 border-b border-[var(--border-soft)] ${
          collapsed
            ? 'flex flex-col items-center gap-2 px-2 py-3'
            : 'flex h-16 items-center justify-between gap-2 px-4'
        }`}
      >
        {collapsed ? (
          <SholixLogo variant="symbol" size="md" />
        ) : (
          <div className="min-w-0 space-y-0.5">
            <SholixLogo variant="horizontal" size="sm" />
            <span className="block truncate text-[11px] font-medium text-[var(--text-secondary)]">
              All your tools. One place.
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Lebarkan sidebar navigasi' : 'Ciutkan sidebar navigasi'}
          title={collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'}
          className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="px-4 py-3">
        {collapsed ? (
          <button
            type="button"
            onClick={() => {
              onToggleCollapse();
              window.requestAnimationFrame(() => searchInputRef.current?.focus());
            }}
            aria-label="Cari tool (Ctrl+K)"
            title="Cari tool (Ctrl+K)"
            className="mx-auto flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <div className="relative">
            <label htmlFor="sidebar-tool-search" className="sr-only">
              Cari tool cepat
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id="sidebar-tool-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (route.kind !== 'tools') {
                  onNavigateTools('all');
                }
              }}
              onFocus={() => {
                if (route.kind !== 'tools' && searchQuery.trim()) {
                  onNavigateTools('all');
                }
              }}
              placeholder="Cari tool (Ctrl+K)"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>
        )}
      </div>

      <nav aria-label="Navigasi desktop" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {!collapsed && (
          <p className="mb-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Utama
          </p>
        )}
        <ul className="space-y-1">
          <li>
            <button
              type="button"
              onClick={onNavigateDownloader}
              aria-current={isDownloader ? 'page' : undefined}
              aria-label="Downloader"
              title="Downloader"
              className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                isDownloader
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-transparent bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">Downloader</span>}
            </button>
          </li>

          <li>
            <button
              type="button"
              onClick={() => onNavigateTools('all')}
              aria-current={isAllTools ? 'page' : undefined}
              aria-label="Semua Tools"
              title="Semua Tools"
              className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                isAllTools
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">Semua Tools</span>}
            </button>
          </li>
        </ul>

        {!collapsed && (
          <p className="mb-1.5 mt-5 px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Kategori
          </p>
        )}
        <ul className={`space-y-1 ${collapsed ? 'mt-4 border-t border-[var(--border-soft)] pt-3' : ''}`}>
          {TOOL_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const isActive =
              (route.kind === 'tools' && route.category === cat.id) ||
              (route.kind === 'tool' && activeToolCategory === cat.id);

            return (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => onNavigateTools(cat.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={cat.label}
                  title={cat.label}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  } ${collapsed ? 'justify-center px-0' : ''}`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="truncate">{cat.label}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        {pinnedTools.length > 0 && (
          <>
            {!collapsed && (
              <p className="mb-1.5 mt-5 flex items-center gap-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <Star className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                <span>Favorit</span>
              </p>
            )}
            <ul className={`space-y-1 ${collapsed ? 'mt-4 border-t border-[var(--border-soft)] pt-3' : ''}`}>
              {pinnedTools.map((tool) => {
                const ToolIcon = tool.icon;
                const activeTool = route.kind === 'tool' && route.toolId === tool.id;
                return (
                  <li key={tool.id}>
                    <button
                      type="button"
                      onClick={() => onOpenTool(tool.id)}
                      aria-current={activeTool ? 'page' : undefined}
                      aria-label={tool.name}
                      title={tool.name}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                        activeTool
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      } ${collapsed ? 'justify-center px-0' : ''}`}
                    >
                      <ToolIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{tool.name}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-[var(--border-soft)] px-4 py-3">
        {canInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            aria-label="Instal Aplikasi ke Perangkat"
            title="Instal App"
            className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">Instal App</span>}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Pengaturan & Preset"
          title="Pengaturan & Preset"
          className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] ${
            collapsed ? 'justify-center px-0' : ''
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">Pengaturan</span>}
        </button>
      </div>
    </aside>
  );
}
