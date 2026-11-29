import { notFound } from 'next/navigation';
import { ScanPanel } from '@/components/scan/scan-panel';
import { ChevronRight, QrCode } from 'lucide-react';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { requireUser } from '@/modules/identity';
import { getPayPolicyConfig } from '@/server/admin-config';

export const metadata = { title: 'Scan QR' };

export default async function ScanPage() {
  await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.scan) notFound();

  return (
    <div className="space-y-6 pt-2">
      <PageHeader
        title="Scan QR"
        description="Scan a payment code, or paste the payment link."
        back={{ href: '/', label: 'Home' }}
      />
      <ScanPanel />
      <ListGroup>
        <ListRow
          leading={<QrCode aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
          title="Show my code"
          subtitle="Let someone scan to pay you"
          href="/receive"
          trailing={<ChevronRight aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
        />
      </ListGroup>
    </div>
  );
}
