import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { buttonClasses } from '@/components/ui/button';
import { AccountMenu, type AccountMenuProps } from './account-menu';

export type NavbarAccount = AccountMenuProps;

export function Navbar({
  account,
  showLogoOnDesktop = false,
}: {
  account: NavbarAccount | null;
  showLogoOnDesktop?: boolean;
}) {
  return (
    <header className="flex h-[calc(3.5rem_+_env(safe-area-inset-top))] w-full items-center justify-between px-5 pt-[env(safe-area-inset-top)] md:h-14 md:px-6 md:pt-0">
      <Link
        href="/"
        aria-label="Spurs Pay home"
        className={`-ml-1 inline-flex h-11 items-center rounded-control px-1 ${showLogoOnDesktop ? '' : 'md:invisible'}`}
      >
        <Logo />
      </Link>

      {account ? (
        <AccountMenu account={account} />
      ) : (
        <Link href="/auth/login" className={buttonClasses('primary', 'md')}>
          Sign in
        </Link>
      )}
    </header>
  );
}
