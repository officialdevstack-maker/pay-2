import { cn } from '@/lib/cn';
import { GLYPH_PATH } from './glyph';

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect width="512" height="512" rx="112" fill="var(--primary)" />
      <path
        d={GLYPH_PATH}
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="44"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark size={size} />
      <span className="text-lg font-medium tracking-tight">Spurs Pay</span>
    </span>
  );
}
