import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { Banner } from '@/components/ui/banner';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireUser } from '@/modules/identity';
import { resolveReceiveCode } from '@/modules/receive';
import { getPayPolicyConfig } from '@/server/admin-config';

export const metadata = { title: 'Send money' };

export default async function PersonCodePage({ params }: { params: Promise<{ token: string }> }) {
  const user = await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.scan) notFound();
  const { token } = await params;
  const ip = (await headers()).get('x-real-ip') ?? undefined;
  const person = await resolveReceiveCode(user.id, token, ip);
  if (!person) notFound();
  if (person.isSelf) redirect('/receive');

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Send money" back={{ href: '/scan', label: 'Scan QR' }} />
      <Card className="flex flex-col items-center gap-3 p-6 text-center">
        <Avatar name={person.name} seed={person.tag} size={48} decorative={false} />
        <div>
          <p className="type-heading">{person.name}</p>
          <p className="type-body-sm text-muted">@{person.tag}</p>
        </div>
      </Card>
      {features.send ? (
        <Link href={`/send?to=${encodeURIComponent(person.tag)}`} className={buttonClasses('primary', 'lg', 'w-full')}>
          Send to @{person.tag}
        </Link>
      ) : (
        <Banner tone="info">Sending money is not available right now.</Banner>
      )}
    </div>
  );
}
