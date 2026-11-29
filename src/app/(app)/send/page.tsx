import { notFound } from 'next/navigation';
import { SendForm } from '@/components/send/send-form';
import { PageHeader } from '@/components/ui/page-header';
import { requireUser } from '@/modules/identity';
import { getPayPolicyConfig } from '@/server/admin-config';

export const metadata = { title: 'Send' };

export default async function SendPage() {
  await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.send) notFound();

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Send" description="Send money from your Spurs Wallet to a Spurs tag." back={{ href: '/', label: 'Home' }} />
      <SendForm />
    </div>
  );
}
