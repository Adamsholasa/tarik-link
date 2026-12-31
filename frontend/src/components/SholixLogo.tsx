export type SholixLogoVariant = 'horizontal' | 'symbol' | 'wordmark';
export type SholixLogoSize = 'sm' | 'md' | 'lg';

interface SholixLogoProps {
  variant?: SholixLogoVariant;
  size?: SholixLogoSize;
  className?: string;
}

const SYMBOL_HEIGHT_CLASS: Record<SholixLogoSize, string> = {
  sm: 'h-6 w-auto',
  md: 'h-8 w-auto',
  lg: 'h-10 w-auto',
};

const WORDMARK_HEIGHT_CLASS: Record<SholixLogoSize, string> = {
  sm: 'h-[15px] w-auto',
  md: 'h-[20px] w-auto',
  lg: 'h-[26px] w-auto',
};

const GAP_CLASS: Record<SholixLogoSize, string> = {
  sm: 'gap-2',
  md: 'gap-2.5',
  lg: 'gap-3',
};

export function SholixLogo({
  variant = 'horizontal',
  size = 'md',
  className = '',
}: SholixLogoProps) {
  const showSymbol = variant === 'horizontal' || variant === 'symbol';
  const showWordmark = variant === 'horizontal' || variant === 'wordmark';

  return (
    <span
      className={`inline-flex shrink-0 items-center ${showSymbol && showWordmark ? GAP_CLASS[size] : ''} ${className}`}
    >
      {showSymbol && (
        <img
          src="/brand/sholix-symbol.png"
          alt={showWordmark ? '' : 'SHOLIX'}
          aria-hidden={showWordmark ? true : undefined}
          width={281}
          height={251}
          draggable={false}
          className={`${SYMBOL_HEIGHT_CLASS[size]} shrink-0 select-none object-contain`}
        />
      )}

      {showWordmark && (
        <>
          <img
            src="/brand/sholix-wordmark-light.png"
            alt="SHOLIX"
            width={691}
            height={128}
            draggable={false}
            className={`sholix-wordmark-light ${WORDMARK_HEIGHT_CLASS[size]} shrink-0 select-none object-contain`}
          />
          <img
            src="/brand/sholix-wordmark-dark.png"
            alt="SHOLIX"
            width={691}
            height={128}
            draggable={false}
            className={`sholix-wordmark-dark ${WORDMARK_HEIGHT_CLASS[size]} shrink-0 select-none object-contain`}
          />
        </>
      )}
    </span>
  );
}
