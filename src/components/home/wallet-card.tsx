import { useId } from 'react';
import { Banner } from '@/components/ui/banner';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { WalletBalanceResult } from '@/modules/wallet-client';
import { BalanceReveal } from './balance-reveal';

export function WalletCard({ wallet, walletUrl }: { wallet: WalletBalanceResult; walletUrl?: string }) {
  const headingId = useId();
  if (wallet.status === 'disabled') return null;
  if (wallet.status === 'not_opened' && !walletUrl) return null;

  return (
    <section aria-labelledby={headingId}>
      <Card className="space-y-4 p-6">
        <h2 id={headingId} className="type-body-sm text-muted">
          Spurs Wallet
        </h2>
        {wallet.status === 'ok' ? (
          <>
            <BalanceReveal kobo={wallet.balance.toString()} />
            {walletUrl ? (
              <a href={walletUrl} className={buttonClasses('secondary', 'lg', 'w-full')}>
                Add money
              </a>
            ) : null}
          </>
        ) : wallet.status === 'not_opened' ? (
          <>
            <p className="type-body">Open Spurs Wallet to add money and pay from your balance.</p>
            {walletUrl ? (
              <a href={walletUrl} className={buttonClasses('secondary', 'lg', 'w-full')}>
                Open Spurs Wallet
              </a>
            ) : null}
          </>
        ) : (
          <Banner tone="warning">
            {wallet.status === 'inactive'
              ? 'Your Wallet is unavailable right now.'
              : 'We could not load your Wallet balance. Try again shortly.'}
          </Banner>
        )}
      </Card>
    </section>
  );
}
