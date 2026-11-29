import { Check, Clock, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CloseRequestButton } from '@/components/request/close-request-button';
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
import { approvalUrl, getRequestFor } from '@/modules/requests';
import { checkWalletFunds } from '@/modules/wallet-client';
import { getPayPolicyConfig } from '@/server/admin-config';

const PANEL = {
  paid: { icon: Check, box: 'bg-success-soft text-success', title: 'Request paid' },
  expired: { icon: Clock, box: 'bg-warning-soft text-foreground', title: 'This request has expired' },
  cancelled: { icon: X, box: 'bg-danger-soft text-danger', title: 'This request was cancelled' },
  declined: { icon: X, box: 'bg-danger-soft text-danger', title: 'This request was declined' },
} as const;

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.request) notFound();
  const { id } = await params;
  const found = await getRequestFor(user.id, id);
  if (!found) notFound();
  const { row, status, side, requester, payer } = found;
  const panel = status === 'requested' ? null : PANEL[status];
  const payerView = side === 'payer';
  const short =
    payerView &&
    status === 'requested' &&
    (await checkWalletFunds({ userId: user.id, amount: row.amount })).status === 'insufficient';
  const walletHref = payerView && status === 'requested' && !short ? approvalUrl(row.id) : null;
  return (
    <div className="space-y-6 pt-2">
      <PageHeader title={payerView ? 'Review request' : 'Request'} back={{ href: '/request', label: 'Request' }} />
      <Card className="space-y-3 p-6">
        <p className="type-body-sm text-muted">{payerView ? `${requester.name} is requesting` : `Waiting for ${payer.name}`}</p>
        <AmountDisplay kobo={row.amount} size="xl" />
      </Card>
      <ListGroup>
        <ListRow title={payerView ? 'From' : 'To'} subtitle={payerView ? requester.name : payer.name} />
        {row.note ? <ListRow title="Note" subtitle={row.note} /> : null}
        {status === 'requested' ? <ListRow title="Respond before" subtitle={formatReceiptDate(row.expiresAt)} /> : null}
        {status === 'paid' && row.resolvedAt ? <ListRow title="Paid" subtitle={formatReceiptDate(row.resolvedAt)} /> : null}
        {row.transferReference ? <ListRow title="Payment reference" subtitle={row.transferReference} /> : null}
      </ListGroup>
      {panel ? (
        <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
          <span className={cn('inline-flex size-14 items-center justify-center rounded-full', panel.box)}><panel.icon aria-hidden="true" size={28} strokeWidth={1.75} /></span>
          <h2 className="type-heading">{panel.title}</h2>
        </div>
      ) : null}
      {status === 'requested' ? (
        <div className="space-y-2">
          {payerView ? (
            <>
              {short ? <InsufficientFundsBanner walletUrl={env.WALLET_APP_URL || undefined} /> : null}
              {walletHref ? <a href={walletHref} className={buttonClasses('primary', 'lg', 'w-full')}>Continue to Spurs Wallet</a> : null}
              <CloseRequestButton id={row.id} action="decline">Decline request</CloseRequestButton>
            </>
          ) : <CloseRequestButton id={row.id} action="cancel">Cancel request</CloseRequestButton>}
        </div>
      ) : (
        <Link href="/request" className={buttonClasses('primary', 'lg', 'w-full')}>Done</Link>
      )}
    </div>
  );
}
