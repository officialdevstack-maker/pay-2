import { notFound, redirect } from 'next/navigation';
import { checkTag } from '@/lib/tag';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { eq } from 'drizzle-orm';

export default async function PersonQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const checked = checkTag(`@${decodeURIComponent(token).replace(/^@/, '')}`);
  if (!checked.ok) notFound();
  const [user] = await db
    .select({ id: payUsers.id })
    .from(payUsers)
    .where(eq(payUsers.tag, checked.tag))
    .limit(1);
  if (!user) notFound();
  redirect(`/send?recipient=${encodeURIComponent(checked.tag)}`);
}
