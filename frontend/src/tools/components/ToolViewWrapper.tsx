import { Suspense } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { motion } from 'framer-motion';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { getCategoryLabel, type ToolDefinition } from '../registry';

interface ToolViewWrapperProps {
  tool: ToolDefinition;
  onBackToCatalog: () => void;
  onGoDownloader: () => void;
}

function ToolLoadingSkeleton() {
  return (
    <SpotlightCard className="p-5 sm:p-6">
      <div className="space-y-4">
        <div className="skeleton-shimmer h-6 w-48 rounded-lg" />
        <div className="skeleton-shimmer h-28 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="skeleton-shimmer h-12 rounded-xl" />
          <div className="skeleton-shimmer h-12 rounded-xl" />
        </div>
      </div>
    </SpotlightCard>
  );
}

export function ToolViewWrapper({
  tool,
  onBackToCatalog,
  onGoDownloader,
}: ToolViewWrapperProps) {
  const Icon = tool.icon;
  const ToolComponent = tool.component;

  return (
    <section aria-labelledby="active-tool-heading" className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Katalog Tools</span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onGoDownloader}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-default)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Downloader</span>
          </motion.button>
        </div>

        <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">
          {getCategoryLabel(tool.category)}
        </span>
      </div>

      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2
              id="active-tool-heading"
              className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl"
            >
              {tool.name}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              {tool.description}
            </p>
          </div>
        </div>
      </SpotlightCard>

      <Suspense fallback={<ToolLoadingSkeleton />}>
        <ToolComponent />
      </Suspense>
    </section>
  );
}
