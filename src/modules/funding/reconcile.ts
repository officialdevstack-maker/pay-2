import 'server-only';
import { and, eq, lt, or } from 'drizzle-orm';
import { getPayPolicyConfig } from '@/server/admin-config';
import { db } from '@/server/db/client';
import { fundingRequests } from '@/server/db/schema';

export async function reconcileStaleFunding(limit = 50): Promise<number> {
  const now = new Date();
  const creationCutoff = new Date(now.getTime() - 10 * 60 * 1000);
  const { checkout } = await getPayPolicyConfig();
  const closeCutoff = new Date(now.getTime() - checkout.attemptGraceSeconds * 1000);

  const toUnknown = await db
    .select({ id: fundingRequests.id })
    .from(fundingRequests)
    .where(
      and(
        eq(fundingRequests.status, 'creating'),
        lt(fundingRequests.createdAt, creationCutoff),
      ),
    )
    .limit(limit);

  let reconciled = 0;
  for (const row of toUnknown) {
    const [updated] = await db
      .update(fundingRequests)
      .set({ status: 'unknown', resolvedAt: null })
      .where(and(eq(fundingRequests.id, row.id), eq(fundingRequests.status, 'creating')))
      .returning({ id: fundingRequests.id });
    if (updated) reconciled += 1;
  }

  const toFailed = await db
    .select({ id: fundingRequests.id })
    .from(fundingRequests)
    .where(
      and(
        or(eq(fundingRequests.status, 'pending'), eq(fundingRequests.status, 'unknown')),
        lt(fundingRequests.expiresAt, closeCutoff),
      ),
    )
    .limit(limit);

  for (const row of toFailed) {
    const [updated] = await db
      .update(fundingRequests)
      .set({ status: 'failed', resolvedAt: now })
      .where(and(eq(fundingRequests.id, row.id), or(eq(fundingRequests.status, 'pending'), eq(fundingRequests.status, 'unknown'))))
      .returning({ id: fundingRequests.id });
    if (updated) reconciled += 1;
  }

  return reconciled;
}
