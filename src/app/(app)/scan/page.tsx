import { notFound } from 'next/navigation';
import { ScanPanel } from '@/components/scan/scan-panel';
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
    </div>
  );
}
