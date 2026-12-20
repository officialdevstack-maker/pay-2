import { useId } from 'react';
import { Clock } from 'lucide-react';
import Link from 'next/link';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { formatActivityTime } from '@/lib/datetime';
import { activityHref, type ActivityItem } from '@/modules/activity';

export function RecentActivity({ items }: { items: ActivityItem[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-3 flex items-center justify-between">
        <h2 id={headingId} className="type-heading">
          Recent activity
        </h2>
        <Link href="/activity" className="type-body-sm inline-flex h-11 items-center px-2 font-medium text-primary">
          See all
        </Link>
      </div>
      {items.length === 0 ? (
        <Card>
          <EmptyState icon={Clock}>No activity yet.</EmptyState>
        </Card>
      ) : (
        <ListGroup>
          {items.map((item) => (
            <ListRow
              key={item.reference}
              leading={<Avatar name={item.title} />}
              title={item.title}
              subtitle={`${item.label} · ${formatActivityTime(item.createdAt)}`}
              trailing={
                <AmountDisplay
                  kobo={item.currency ? undefined : item.amount}
                  amountMinor={item.currency ? item.amount : undefined}
                  currency={item.currency}
                  decimals={item.decimals}
                  sign={item.kind}
                />
              }
              href={activityHref(item)}
            />
          ))}
        </ListGroup>
      )}
    </section>
  );
}