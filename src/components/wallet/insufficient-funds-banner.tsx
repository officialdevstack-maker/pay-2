import { Banner } from '@/components/ui/banner';

export function InsufficientFundsBanner({ walletUrl }: { walletUrl?: string }) {
  return (
    <Banner
      tone="warning"
      action={walletUrl ? <a href={walletUrl} className="inline-flex min-h-11 items-center">Add money</a> : undefined}
    >
      Your Wallet balance is not enough for this payment.
    </Banner>
  );
}
