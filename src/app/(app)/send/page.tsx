import { notFound } from 'next/navigation';
import { SendForm } from '@/components/send/send-form';
import { PageHeader } from '@/components/ui/page-header';
import { requireUser } from '@/modules/identity';
import { getPayPolicyConfig } from '@/server/admin-config';
import { getWalletBalance } from '@/modules/wallet-client';

export const metadata = { title: 'Send' };

export default async function SendPage({ searchParams }: { searchParams: Promise<{ recipient?: string; to?: string }> }) {
  const user = await requireUser();
  const { recipient = '', to = '' } = await searchParams;
  const { features } = await getPayPolicyConfig();
  if (!features.send) notFound();
  const wallet = await getWalletBalance({ userId: user.id, enabled: features.walletBalance });
  const balanceKobo = wallet.status === 'ok' ? wallet.balance.toString() : undefined;

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Send" description="Send money from your Spurs Wallet to a Spurs tag." back={{ href: '/', label: 'Home' }} />
      <SendForm balanceKobo={balanceKobo} initialRecipient={(to || recipient).replace(/^@/, '')} />
    </div>
  );
}
