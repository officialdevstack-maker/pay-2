import { Clock } from 'lucide-react';
import { notFound } from 'next/navigation';
import { RequestForm } from '@/components/request/request-form';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { formatActivityTime } from '@/lib/datetime';
import { requireUser } from '@/modules/identity';
import { listRequests, type RequestStatus } from '@/modules/requests';
import { getPayPolicyConfig } from '@/server/admin-config';

const LABEL: Record<RequestStatus, string> = {
  requested: 'Waiting',
  paid: 'Paid',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

type Item = Awaited<ReturnType<typeof listRequests>>['incoming'][number];

function Section({ title, items }: { title: string; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="type-heading">{title}</h2>
      <ListGroup>
        {items.map((item) => (
          <ListRow
            key={item.id}
            title={item.counterparty.name}
            subtitle={`${LABEL[item.status]} · ${formatActivityTime(item.createdAt)}`}
            trailing={<AmountDisplay kobo={item.amount} />}
            href={`/request/${item.id}`}
          />
        ))}
      </ListGroup>
    </section>
  );
}

export default async function RequestPage() {
  const user = await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.request) notFound();
  const { incoming, outgoing } = await listRequests(user.id);
  return (
    <div className="space-y-8 pt-2">
      <PageHeader title="Request" description="Ask a Spurs tag to pay you. Nothing is taken until they approve." back={{ href: '/', label: 'Home' }} />
      <Section title="Requests to you" items={incoming} />
      <RequestForm />
      <Section title="Your requests" items={outgoing} />
      {incoming.length === 0 && outgoing.length === 0 ? (
        <Card><EmptyState icon={Clock}>No requests yet.</EmptyState></Card>
      ) : null}
    </div>
  );
}
