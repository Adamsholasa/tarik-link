import { useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Upload } from 'lucide-react';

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
      className={`spotlight-card cq-card relative rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] ${className}`}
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

interface SquashToggleProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  onToggle: () => void;
}

export function SquashToggle({
  id,
  checked,
  disabled = false,
  ariaLabelledBy,
  ariaLabel,
  onToggle,
}: SquashToggleProps) {
  return (
    <motion.button
      whileTap={{ scale: disabled ? 1 : 0.94 }}
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onToggle}
      className="inline-flex min-h-[44px] min-w-[56px] shrink-0 items-center justify-center rounded-xl p-1 disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
          checked
            ? 'border-[var(--accent)] bg-[var(--accent)]'
            : 'border-[var(--border-default)] bg-[var(--bg-subtle)]'
        }`}
      >
        <motion.span
          key={checked ? 'on' : 'off'}
          initial={false}
          animate={{
            x: checked ? 22 : 2,
            scaleX: [1, 1.24, 1],
          }}
          transition={{
            x: { type: 'spring', stiffness: 500, damping: 30 },
            scaleX: { duration: 0.22, ease: 'easeOut' },
          }}
          className={`inline-block h-5 w-5 rounded-full ${
            checked ? 'bg-[var(--accent-ink)]' : 'bg-[var(--text-primary)]'
          }`}
        />
      </span>
    </motion.button>
  );
}

interface FileDropzoneProps {
  id: string;
  accept?: string;
  multiple?: boolean;
  label: string;
  hint?: string;
  onFilesSelected: (files: FileList) => void;
}

export function FileDropzone({
  id,
  accept,
  multiple = false,
  label,
  hint,
  onFilesSelected,
}: FileDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      onFilesSelected(event.dataTransfer.files);
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onFilesSelected(event.target.files);
      event.target.value = '';
    }
  };

  return (
    <div>
      <motion.label
        htmlFor={id}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        animate={{ scale: isDragging ? 1.015 : 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-3 text-center transition-colors ${
          isDragging
            ? 'border-[var(--accent)] bg-[var(--bg-subtle)]'
            : 'border-[var(--border-default)] bg-[var(--bg-ground)] hover:border-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
        }`}
      >
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <Upload
            className={`h-4 w-4 transition-transform ${isDragging ? '-translate-y-0.5 text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}
            aria-hidden="true"
          />
          <span>{label}</span>
        </span>
        {hint && <span className="text-xs text-[var(--text-secondary)]">{hint}</span>}
      </motion.label>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleInputChange}
        className="sr-only"
      />
    </div>
  );
}
