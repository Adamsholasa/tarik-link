import { SpotlightCard } from './MotionPrimitives';

export function PreviewSkeleton() {
  return (
    <SpotlightCard
      aria-label="Memuat pratinjau tautan"
      className="p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="skeleton-shimmer h-4 w-28 rounded-md" />
        <div className="flex items-center gap-2">
          <div className="skeleton-shimmer h-6 w-20 rounded-md" />
          <div className="skeleton-shimmer h-6 w-14 rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr] sm:items-start">
        <div className="skeleton-shimmer aspect-video w-full rounded-lg sm:aspect-[4/3]" />
        <div className="space-y-2.5 pt-1">
          <div className="skeleton-shimmer h-5 w-11/12 rounded-md" />
          <div className="skeleton-shimmer h-5 w-3/5 rounded-md" />
          <div className="skeleton-shimmer h-3.5 w-44 rounded-md" />
        </div>
      </div>

      <div className="mt-4">
        <div className="skeleton-shimmer mb-2 h-4 w-36 rounded-md" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="skeleton-shimmer h-[48px] rounded-lg" />
          <div className="skeleton-shimmer h-[48px] rounded-lg" />
          <div className="skeleton-shimmer h-[48px] rounded-lg" />
          <div className="skeleton-shimmer h-[48px] rounded-lg" />
        </div>
      </div>

      <div className="skeleton-shimmer mt-5 h-[48px] w-full rounded-lg" />
    </SpotlightCard>
  );
}
