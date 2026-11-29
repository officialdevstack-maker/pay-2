import { useId } from 'react';
import { ChevronRight, Circle } from 'lucide-react';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';

export interface SetupItem {
  label: string;
  href: string;
}

export function SetupChecklist({ items }: { items: SetupItem[] }) {
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="type-heading mb-3">
        Finish setting up
      </h2>
      <ListGroup>
        {items.map((item) => (
          <ListRow
            key={item.label}
            href={item.href}
            leading={<Circle aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
            title={item.label}
            trailing={<ChevronRight aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
          />
        ))}
      </ListGroup>
    </section>
  );
}
