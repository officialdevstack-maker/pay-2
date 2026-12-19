'use client';

import { ChevronDown, ExternalLink, LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { cn } from '@/lib/cn';

export interface AccountMenuProps {
  label: string;
  email?: string;
  seed: string;
  picture?: string;
  accountsUrl: string;
}

const item =
  'flex h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium hover:bg-sunken';

export function AccountMenu({ account }: { account: AccountMenuProps }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account menu for ${account.label}`}
        className="flex h-11 items-center gap-2 rounded-full pr-2 transition duration-press hover:bg-sunken focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ProfileAvatar name={account.label} seed={account.seed} picture={account.picture} size={32} />
        <span className="type-body-sm hidden max-w-40 truncate font-medium md:block">{account.label}</span>
        <ChevronDown
          aria-hidden="true"
          size={16}
          strokeWidth={1.75}
          className={cn('text-muted transition-transform duration-press', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 rounded-control border border-border bg-surface p-1.5 shadow-[0_8px_32px_rgb(0_0_0/0.16)]"
        >
          <div className="border-b border-border px-3 py-2.5">
            <p className="type-body-strong truncate">{account.label}</p>
            {account.email ? <p className="type-caption truncate text-muted">{account.email}</p> : null}
          </div>
          <div className="py-1">
            <Link href="/settings" className={item} onClick={() => setOpen(false)}>
              <Settings aria-hidden="true" size={18} strokeWidth={1.75} className="text-muted" />
              Settings
            </Link>
            <a href={account.accountsUrl} className={item}>
              <ExternalLink aria-hidden="true" size={18} strokeWidth={1.75} className="text-muted" />
              Manage in Spurs Accounts
            </a>
            <form action="/auth/logout" method="post">
              <button type="submit" className={cn(item, 'text-primary')}>
                <LogOut aria-hidden="true" size={18} strokeWidth={1.75} />
                Sign out
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
