import type { RefObject } from 'react';
import { ArrowRight, Clock, Search, Star, X } from 'lucide-react';
import { motion } from 'framer-motion';

import { SpotlightCard } from '../../components/MotionPrimitives';
import {
  findToolById,
  getCategoryLabel,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  type ToolCategory,
  type ToolDefinition,
} from '../registry';

interface ToolsCatalogProps {
  selectedCategory: 'all' | ToolCategory;
  searchQuery: string;
  pinnedToolIds: string[];
  recentToolIds: string[];
  catalogSearchRef: RefObject<HTMLInputElement | null>;
  onSelectCategory: (cat: 'all' | ToolCategory) => void;
  onSearchChange: (value: string) => void;
  onOpenTool: (toolId: string) => void;
  onTogglePin: (toolId: string) => void;
}

export function ToolsCatalog({
  selectedCategory,
  searchQuery,
  pinnedToolIds,
  recentToolIds,
  catalogSearchRef,
  onSelectCategory,
  onSearchChange,
  onOpenTool,
  onTogglePin,
}: ToolsCatalogProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const pinnedSet = new Set(pinnedToolIds);

  const pinnedTools = pinnedToolIds
    .map((id) => findToolById(id))
    .filter((item): item is ToolDefinition => Boolean(item));

  const recentTools = recentToolIds
    .map((id) => findToolById(id))
    .filter((item): item is ToolDefinition => Boolean(item));

  const showQuickHub = selectedCategory === 'all' && !normalizedQuery && (pinnedTools.length > 0 || recentTools.length > 0);

  const filteredTools = TOOL_REGISTRY.filter((tool) => {
    if (selectedCategory !== 'all' && tool.category !== selectedCategory) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      tool.name.toLowerCase().includes(normalizedQuery) ||
      tool.description.toLowerCase().includes(normalizedQuery) ||
      tool.keywords.some((kw) => kw.includes(normalizedQuery))
    );
  });

  return (
    <section aria-labelledby="tools-catalog-heading" className="space-y-4 sm:space-y-5">
      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="tools-catalog-heading"
              className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl"
            >
              Katalog Tools Client-Side ({TOOL_REGISTRY.length})
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Semua alat berjalan langsung di browser perangkat Anda tanpa antrean server.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <label htmlFor="catalog-tool-search" className="sr-only">
              Cari alat di katalog
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              ref={catalogSearchRef}
              id="catalog-tool-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari QR, PDF, Base64, Zakat..."
              className={`min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] py-2 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] ${
                searchQuery ? 'pr-12' : 'pr-3.5'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus kata kunci pencarian"
                className="absolute right-0.5 top-1/2 inline-flex h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter kategori tool"
          className="scroll-snap-row mt-4 flex gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => onSelectCategory('all')}
            className={`scroll-snap-item min-h-[44px] shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
              selectedCategory === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Semua ({TOOL_REGISTRY.length})
          </button>

          {TOOL_CATEGORIES.map((cat) => {
            const count = TOOL_REGISTRY.filter((t) => t.category === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectCategory(cat.id)}
                className={`scroll-snap-item min-h-[44px] shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>
      </SpotlightCard>

      {showQuickHub && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            pinnedTools.length > 0 && recentTools.length > 0 ? 'md:grid-cols-2' : ''
          }`}
        >
          {pinnedTools.length > 0 && (
            <SpotlightCard className="p-4">
              <div className="mb-2.5 flex items-center gap-2">
                <Star className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Favorit ({pinnedTools.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {pinnedTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => onOpenTool(tool.id)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span>{tool.name}</span>
                    </button>
                  );
                })}
              </div>
            </SpotlightCard>
          )}

          {recentTools.length > 0 && (
            <SpotlightCard className="p-4">
              <div className="mb-2.5 flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Terakhir Dipakai
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => onOpenTool(tool.id)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span>{tool.name}</span>
                    </button>
                  );
                })}
              </div>
            </SpotlightCard>
          )}
        </div>
      )}

      {filteredTools.length === 0 ? (
        <SpotlightCard className="p-6 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Tool dengan kata kunci tersebut tidak ditemukan.
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Coba reset pencarian atau pilih kategori Semua Tools.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onSelectCategory('all');
            }}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Tampilkan Semua Tools
          </button>
        </SpotlightCard>
      ) : (
        <motion.div layout className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredTools.map((tool) => {
            const Icon = tool.icon;
            const isPinned = pinnedSet.has(tool.id);
            return (
              <motion.div
                key={tool.id}
                layout
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              >
                <SpotlightCard className="flex h-full flex-col p-4 sm:p-5">
                  <div className="cq-card-header flex items-start justify-between gap-2">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                        {getCategoryLabel(tool.category)}
                      </span>
                      <button
                        type="button"
                        aria-pressed={isPinned}
                        aria-label={isPinned ? `Hapus favorit ${tool.name}` : `Sematkan favorit ${tool.name}`}
                        title={isPinned ? 'Hapus dari favorit' : 'Sematkan ke favorit'}
                        onClick={() => onTogglePin(tool.id)}
                        className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                          isPinned
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Star
                          className={`h-4 w-4 ${isPinned ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-3.5 text-base font-bold text-[var(--text-primary)]">
                    {tool.name}
                  </h3>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {tool.description}
                  </p>

                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => onOpenTool(tool.id)}
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                  >
                    <span>Buka Tool</span>
                    <ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  </motion.button>
                </SpotlightCard>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </section>
  );
}
