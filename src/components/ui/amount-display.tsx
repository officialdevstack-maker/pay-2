import { cn } from '@/lib/cn';
import { formatNaira, spokenNaira, type Kobo } from '@/lib/money';

type Size = 'xl' | 'lg' | 'md';
type Sign = 'in' | 'out' | 'none';

const sizes: Record<Size, string> = {
  xl: 'type-amount-xl',
  lg: 'type-amount-lg',
  md: 'type-amount-md',
};

export interface AmountDisplayProps {
  kobo?: Kobo;
  amountMinor?: bigint;
  currency?: string;
  decimals?: number;
  size?: Size;
  sign?: Sign;
  hideZeroKobo?: boolean;
  hidden?: boolean;
  className?: string;
}

export function AmountDisplay({
  kobo,
  amountMinor,
  currency,
  decimals,
  size = 'md',
  sign = 'none',
  hideZeroKobo,
  hidden = false,
  className,
}: AmountDisplayProps) {
  if (kobo === undefined && (amountMinor === undefined || !currency || decimals === undefined)) {
    throw new Error('Provide either kobo or an amount, currency, and decimals.');
  }
  const text = kobo !== undefined
    ? formatNaira(kobo, { hideZeroKobo })
    : formatMinorAmount(amountMinor!, currency!, decimals!);
  const prefix = sign === 'in' ? '+' : sign === 'out' ? '\u2212' : '';
  const spoken = kobo !== undefined
    ? spokenNaira(kobo, { sign })
    : `${sign === 'in' ? 'plus ' : sign === 'out' ? 'minus ' : ''}${text}`;

  return (
    <span
      className={cn(
        'amount inline-block',
        sizes[size],
        sign === 'in' ? 'text-success' : 'text-foreground',
        hidden && 'min-w-[7ch]',
        className,
      )}
    >
      <span className="sr-only">{hidden ? 'Balance hidden' : spoken}</span>
      <span aria-hidden="true">{hidden ? '\u2022\u2022\u2022\u2022' : `${prefix}${text}`}</span>
    </span>
  );
}

function formatMinorAmount(amountMinor: bigint, currency: string, decimals: number): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError('Currency decimals must be between 0 and 18.');
  }
  const negative = amountMinor < 0n;
  const absolute = negative ? -amountMinor : amountMinor;
  const divisor = 10n ** BigInt(decimals);
  const whole = absolute / divisor;
  const fraction = decimals ? `.${(absolute % divisor).toString().padStart(decimals, '0')}` : '';
  const grouped = new Intl.NumberFormat('en-US').format(whole);
  const symbol = currency === 'NGN' ? '₦' : `${currency} `;
  return `${negative ? '-' : ''}${symbol}${grouped}${fraction}`;
}
