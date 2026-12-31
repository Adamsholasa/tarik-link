import type { RefObject } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { motion } from 'framer-motion';

import { SpotlightCard } from '../../components/MotionPrimitives';
import {
  getCategoryLabel,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  type ToolCategory,
} from '../registry';

interface ToolsCatalogProps {
  selectedCategory: 'all' | ToolCategory;
  searchQuery: string;
  catalogSearchRef: RefObject<HTMLInputElement | null>;
  onSelectCategory: (cat: 'all' | ToolCategory) => void;
  onSearchChange: (value: string) => void;
  onOpenTool: (toolId: string) => void;
}

export function ToolsCatalog({
  selectedCategory,
  searchQuery,
  catalogSearchRef,
  onSelectCategory,
  onSearchChange,
  onOpenTool,
}: ToolsCatalogProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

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
              Katalog Tools Client-Side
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
              placeholder="Cari QR, JSON, Zakat..."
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
          className="mt-4 flex gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => onSelectCategory('all')}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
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
                className={`min-h-[44px] shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <SpotlightCard key={tool.id} className="flex flex-col p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--accent)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                    {getCategoryLabel(tool.category)}
                  </span>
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
                  <ArrowRight className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                </motion.button>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
