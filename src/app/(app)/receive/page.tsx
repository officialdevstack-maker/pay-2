import QRCode from 'qrcode';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { env } from '@/env';
import { requireUser } from '@/modules/identity';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { eq } from 'drizzle-orm';

export default async function ReceivePage() {
  const user = await requireUser();
  const [payUser] = await db
    .select({ tag: payUsers.tag })
    .from(payUsers)
    .where(eq(payUsers.id, user.id))
    .limit(1);
  if (!payUser?.tag) notFound();

  const url = new URL(`/q/${encodeURIComponent(payUser.tag)}`, env.APP_URL).toString();
  const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 2 });

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Receive" description="Let someone scan this to send you money." back={{ href: '/', label: 'Home' }} />
      <Card className="flex flex-col items-center gap-4 p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={dataUrl} alt={`QR code for @${payUser.tag}`} width={320} height={320} />
        <p className="type-heading">@{payUser.tag}</p>
        <p className="type-body-sm break-all text-center text-muted">{url}</p>
      </Card>
    </div>
  );
}
