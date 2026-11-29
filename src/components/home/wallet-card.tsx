import { useId } from 'react';
import { Banner } from '@/components/ui/banner';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { WalletBalanceResult } from '@/modules/wallet-client';
import { BalanceReveal } from './balance-reveal';

export function WalletCard({ wallet, addMoneyUrl }: { wallet: WalletBalanceResult; addMoneyUrl?: string }) {
  const headingId = useId();
  if (wallet.status === 'disabled' && !addMoneyUrl) return null;

  return (
    <section aria-labelledby={headingId}>
      <Card className="space-y-4 p-6">
        <h2 id={headingId} className="type-body-sm text-muted">
          Spurs Wallet
        </h2>
        {wallet.status === 'ok' ? (
          <>
            <BalanceReveal kobo={wallet.balance.toString()} />
          </>
        ) : wallet.status === 'unavailable' ? (
          <Banner tone="warning">We could not load your Wallet balance. Try again shortly.</Banner>
        ) : (
          <p className="type-body-sm text-muted">Your balance and funding are managed in Spurs Wallet.</p>
        )}
        {addMoneyUrl ? (
          <a href={addMoneyUrl} className={buttonClasses('secondary', 'lg', 'w-full')}>
            Add money
          </a>
        ) : null}
      </Card>
    </section>
  );
}
