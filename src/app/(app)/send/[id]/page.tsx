import { Check, Clock, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CancelIntentButton } from '@/components/send/cancel-intent-button';
import { AmountDisplay } from '@/components/ui/amount-display';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { InsufficientFundsBanner } from '@/components/wallet/insufficient-funds-banner';
import { env } from '@/env';
import { cn } from '@/lib/cn';
import { formatReceiptDate } from '@/lib/datetime';
import { requireUser } from '@/modules/identity';
import { approvalUrl, getIntentForSender } from '@/modules/send';
import { checkWalletFunds } from '@/modules/wallet-client';
import { getPayPolicyConfig } from '@/server/admin-config';

export const metadata = { title: 'Review transfer' };

const PANEL = {
  completed: { icon: Check, box: 'bg-success-soft text-success', title: 'Transfer sent' },
  expired: { icon: Clock, box: 'bg-warning-soft text-foreground', title: 'This transfer has expired' },
  cancelled: { icon: X, box: 'bg-danger-soft text-danger', title: 'This transfer was cancelled' },
} as const;

export default async function SendIntentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.send) notFound();

  const { id } = await params;
  const found = await getIntentForSender(user.id, id);
  if (!found) notFound();
  const { row, recipient, status } = found;
  const panel = status === 'open' ? null : PANEL[status];
  const short =
    status === 'open' &&
    (await checkWalletFunds({ userId: user.id, amount: row.amount })).status === 'insufficient';

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Review transfer" back={{ href: '/send', label: 'Send' }} />
      <Card className="space-y-3 p-6">
        <p className="type-body-sm text-muted">To {recipient.name}</p>
        <AmountDisplay kobo={row.amount} size="xl" sign="out" />
      </Card>
      <ListGroup>
        <ListRow title="Recipient" subtitle={`${recipient.name} (@${recipient.tag})`} />
        {row.note ? <ListRow title="Note" subtitle={row.note} /> : null}
        {status === 'open' ? <ListRow title="Confirm before" subtitle={formatReceiptDate(row.expiresAt)} /> : null}
        {status === 'completed' && row.completedAt ? <ListRow title="Sent" subtitle={formatReceiptDate(row.completedAt)} /> : null}
        {row.transferReference ? <ListRow title="Payment reference" subtitle={row.transferReference} /> : null}
      </ListGroup>
      {panel ? (
        <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
          <span className={cn('inline-flex size-14 items-center justify-center rounded-full', panel.box)}>
            <panel.icon aria-hidden="true" size={28} strokeWidth={1.75} />
          </span>
          <h2 className="type-heading">{panel.title}</h2>
        </div>
      ) : null}
      {status === 'open' ? (
        <div className="space-y-2">
          {short ? (
            <InsufficientFundsBanner walletUrl={env.WALLET_APP_URL || undefined} />
          ) : (
            <a href={approvalUrl(row.id)} className={buttonClasses('primary', 'lg', 'w-full')}>
              Continue to Spurs Wallet
            </a>
          )}
          <CancelIntentButton id={row.id} />
        </div>
      ) : (
        <Link href={status === 'completed' ? '/' : '/send'} className={buttonClasses('primary', 'lg', 'w-full')}>
          {status === 'completed' ? 'Done' : 'Try again'}
        </Link>
      )}
    </div>
  );
}
