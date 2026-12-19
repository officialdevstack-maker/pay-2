import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { AccountMenu, type AccountMenuProps } from './account-menu';

export type NavbarAccount = AccountMenuProps;

export function Navbar({ account }: { account: NavbarAccount }) {
  return (
    <header className="flex h-14 items-center justify-between px-5 md:hidden">
      <Link href="/" aria-label="Spurs Pay home" className="-ml-1 inline-flex h-11 items-center rounded-control px-1">
        <Logo />
      </Link>
      <AccountMenu account={account} />
    </header>
  );
}
