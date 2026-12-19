import { ChevronDown, ExternalLink, LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';

export interface NavbarAccount {
  label: string;
  email?: string;
  seed: string;
  accountsUrl: string;
}

export function Navbar({ account }: { account: NavbarAccount }) {
  return (
    <header className="relative flex h-14 items-center justify-between px-5 md:px-6">
      <span className="text-lg font-bold tracking-tight">Spurs Pay</span>

      <details className="group relative">
        <summary
          className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-full pr-1 outline-none transition duration-press hover:bg-sunken focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden"
          aria-label="Open account menu"
        >
          <Avatar name={account.label} seed={account.seed} size={32} decorative={false} />
          <ChevronDown
            aria-hidden="true"
            size={16}
            strokeWidth={1.75}
            className="text-muted transition-transform duration-press group-open:rotate-180"
          />
        </summary>

        <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 rounded-control border border-border bg-surface p-1.5 shadow-lg">
          <div className="border-b border-border px-3 py-2.5">
            <p className="type-body-strong truncate">{account.label}</p>
            {account.email ? <p className="type-caption truncate text-muted">{account.email}</p> : null}
          </div>

          <nav aria-label="Account" className="py-1">
            <Link
              href="/settings"
              className="flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium hover:bg-sunken"
            >
              <Settings aria-hidden="true" size={18} strokeWidth={1.75} className="text-muted" />
              Settings
            </Link>
            <a
              href={account.accountsUrl}
              className="flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium hover:bg-sunken"
            >
              <ExternalLink aria-hidden="true" size={18} strokeWidth={1.75} className="text-muted" />
              Manage in Spurs Accounts
            </a>
            <form action="/auth/logout" method="post">
              <button
                type="submit"
                className="flex h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium text-primary hover:bg-sunken"
              >
                <LogOut aria-hidden="true" size={18} strokeWidth={1.75} />
                Sign out
              </button>
            </form>
          </nav>
        </div>
      </details>
    </header>
  );
}
