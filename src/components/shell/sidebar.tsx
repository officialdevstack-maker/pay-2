'use client';

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/brand/logo';
import { BUILT_NAV, isNavActive } from '@/config/nav';
import { cn } from '@/lib/cn';
import { NAV_ICONS } from './app-nav';
import { useSidebar } from './shell-frame';

/** Desktop rail (768 and up). Hidden on mobile, where the tab bar takes over. */
export function Sidebar() {
  const { collapsed, toggle } = useSidebar();
  const pathname = usePathname();
  const hint = (text: string) => (collapsed ? text : undefined);

  return (
    <aside
      id="sidebar"
      className={cn(
        'fixed inset-y-0 left-0 z-20 hidden flex-col border-r border-border bg-surface px-3 pb-4 pt-3 transition-[width] duration-sheet ease-enter md:flex',
        collapsed ? 'w-[72px]' : 'w-60',
      )}
    >
      <div className={cn('flex h-14 items-center gap-2', collapsed ? 'justify-center' : 'pl-0 pr-1')}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls="sidebar"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition duration-press hover:bg-sunken active:bg-sunken"
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" size={20} strokeWidth={1.75} />
          ) : (
            <PanelLeftClose aria-hidden="true" size={20} strokeWidth={1.75} />
          )}
        </button>
        {collapsed ? null : (
          <Link href="/" aria-label="Spurs Pay home" className="inline-flex min-w-0 items-center rounded-control">
            <Logo />
          </Link>
        )}
      </div>

      <nav aria-label="Main" className="mt-2">
        <ul className="space-y-1">
          {BUILT_NAV.map((item) => {
            const Icon = NAV_ICONS[item.icon];
            const active = isNavActive(pathname, item);
            return (
              <li key={item.label}>
                <Link
                  href={item.href}
                  title={hint(item.label)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'type-body-strong flex h-11 items-center gap-3 rounded-control transition duration-press',
                    collapsed ? 'justify-center' : 'px-3',
                    active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-sunken',
                  )}
                >
                  <Icon aria-hidden="true" size={20} strokeWidth={1.75} className="shrink-0" />
                  <span className={cn(collapsed && 'sr-only')}>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

    </aside>
  );
}
