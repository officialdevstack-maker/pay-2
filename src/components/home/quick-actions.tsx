import { HandCoins, QrCode, ScanLine, Send, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { FeatureFlags } from '@/config/features';

const ACTIONS: { flag: keyof FeatureFlags; label: string; href: string; icon: LucideIcon }[] = [
  { flag: 'send', label: 'Send', href: '/send', icon: Send },
  { flag: 'request', label: 'Request', href: '/request', icon: HandCoins },
  { flag: 'scan', label: 'Scan QR', href: '/scan', icon: ScanLine },
  { flag: 'send', label: 'Receive', href: '/receive', icon: QrCode },
];

export function QuickActions({ features }: { features: FeatureFlags }) {
  const visible = ACTIONS.filter((action) => features[action.flag]);
  if (visible.length === 0) return null;

  return (
    <nav aria-label="Money actions">
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(72px,1fr))] gap-2">
        {visible.map(({ label, href, icon: Icon }) => (
          <li key={label}>
            <Link
              href={href}
              className="type-caption flex min-h-14 flex-col items-center gap-2 rounded-control px-1 py-2 transition duration-press active:bg-sunken"
            >
              <span className="inline-flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Icon aria-hidden="true" size={24} strokeWidth={1.75} />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
