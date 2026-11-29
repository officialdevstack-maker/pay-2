import 'server-only';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { env } from '@/env';
import { AppError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { db } from '@/server/db/client';
import { payUsers, receiveCodes } from '@/server/db/schema';

export const RECEIVE_TOKEN = /^[A-Za-z0-9_-]{22}$/;

const newToken = () => randomBytes(16).toString('base64url');
export const receiveUrl = (token: string) => new URL(`/q/${token}`, env.APP_URL).toString();

async function profileOf(userId: string) {
  const [user] = await db
    .select({ tag: payUsers.tag, displayName: payUsers.displayName })
    .from(payUsers)
    .where(eq(payUsers.id, userId))
    .limit(1);
  if (!user?.tag) return null;
  return { tag: user.tag, name: user.displayName ?? `@${user.tag}` };
}

const tagRequired = () => new AppError('TAG_REQUIRED', 'Set a Spurs tag before you share a code.', 409);

export async function getReceiveCode(userId: string) {
  const profile = await profileOf(userId);
  if (!profile) return null;

  await db
    .insert(receiveCodes)
    .values({ userId, token: newToken() })
    .onConflictDoNothing({ target: receiveCodes.userId });
  const [row] = await db
    .select({ token: receiveCodes.token })
    .from(receiveCodes)
    .where(eq(receiveCodes.userId, userId))
    .limit(1);
  if (!row) throw new AppError('INTERNAL', 'Could not load your code.');
  return { ...profile, token: row.token, url: receiveUrl(row.token) };
}

export async function rotateReceiveCode(userId: string): Promise<void> {
  if (!(await profileOf(userId))) throw tagRequired();
  const now = new Date();
  await db
    .insert(receiveCodes)
    .values({ userId, token: newToken() })
    .onConflictDoUpdate({
      target: receiveCodes.userId,
      set: { token: newToken(), rotatedAt: now },
    });
}

export async function resolveReceiveCode(actorId: string, token: string, ip?: string) {
  await Promise.all([
    rateLimit('recipient_lookup', actorId),
    ...(ip ? [rateLimit('recipient_lookup_ip', ip)] : []),
  ]);
  if (!RECEIVE_TOKEN.test(token)) return null;

  const [row] = await db
    .select({ userId: receiveCodes.userId, tag: payUsers.tag, displayName: payUsers.displayName })
    .from(receiveCodes)
    .innerJoin(payUsers, eq(payUsers.id, receiveCodes.userId))
    .where(eq(receiveCodes.token, token))
    .limit(1);
  if (!row?.tag) return null;
  return { name: row.displayName ?? `@${row.tag}`, tag: row.tag, isSelf: row.userId === actorId };
}
