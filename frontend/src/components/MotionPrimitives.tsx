import { useRef, type PointerEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'aside' | 'div';
  'aria-labelledby'?: string;
  'aria-label'?: string;
}

export function SpotlightCard({
  children,
  className = '',
  as = 'section',
  ...ariaProps
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || !cardRef.current) {
      return;
    }
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };

  const Tag = as;

  return (
    <Tag
      ref={cardRef as never}
      onPointerMove={handlePointerMove}
      className={`spotlight-card relative rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] ${className}`}
      {...ariaProps}
    >
      <span
        aria-hidden="true"
        className="spotlight-border pointer-events-none absolute -inset-px rounded-2xl p-[1px]"
      />
      <div className="relative z-[1]">{children}</div>
    </Tag>
  );
}

interface RollingPercentProps {
  value: number;
  className?: string;
}

export function RollingPercent({ value, className = '' }: RollingPercentProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const chars = `${clamped}%`.split('');

  return (
    <span
      className={`inline-flex items-baseline font-mono-tabular ${className}`}
      aria-label={`${clamped} persen`}
    >
      {chars.map((char, idx) => {
        const slot = chars.length - idx;
        if (char === '%') {
          return (
            <span key="pct" className="ml-0.5">
              %
            </span>
          );
        }
        return (
          <span
            key={`slot-${slot}`}
            className="relative inline-flex h-[1.2em] w-[0.62em] items-center justify-center overflow-hidden"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={char}
                initial={{ y: '65%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                exit={{ y: '-65%', opacity: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="inline-block"
              >
                {char}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

interface AnimatedCheckmarkProps {
  className?: string;
}

export function AnimatedCheckmark({ className = 'h-5 w-5' }: AnimatedCheckmarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <motion.circle
        cx="12"
        cy="12"
        r="9"
        initial={{ pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.32, ease: 'easeOut' }}
      />
      <motion.path
        d="M8.5 12.5 11 15l4.5-5.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.24, delay: 0.16, ease: 'easeOut' }}
      />
    </svg>
  );
}
