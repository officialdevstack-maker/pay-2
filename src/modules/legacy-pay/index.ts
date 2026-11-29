import 'server-only';
import { and, eq, ne } from 'drizzle-orm';
import { logger } from '@/lib/logger';
import { post } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { ledgerAccounts, wallets } from '@/server/db/schema';

export async function listLegacyPayBalances(options: { limit?: number; userId?: string } = {}) {
  return db
    .select({
      userId: wallets.userId,
      accountId: wallets.ledgerAccountId,
      status: wallets.status,
      balance: ledgerAccounts.balance,
    })
    .from(wallets)
    .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, wallets.ledgerAccountId))
    .where(
      and(
        eq(wallets.product, 'pay'),
        ne(ledgerAccounts.balance, 0n),
        options.userId ? eq(wallets.userId, options.userId) : undefined,
      ),
    )
    .limit(options.limit ?? 100);
}

export async function migrateLegacyPayBalances(options: { limit?: number; userId?: string; requestId: string }) {
  const rows = await listLegacyPayBalances({ limit: options.limit ?? 50, userId: options.userId });
  let moved = 0;
  let total = 0n;
  const skipped: string[] = [];
  const failed: string[] = [];

  for (const row of rows) {
    if (row.status !== 'active') {
      skipped.push(row.userId);
      continue;
    }
    try {
      const target = await ensureWallet(row.userId, 'wallet');
      if (target.status !== 'active') {
        skipped.push(row.userId);
        continue;
      }
      const result = await post({
        type: 'legacy_migration',
        idempotency: { scope: 'legacy-pay-migration', key: `user:${row.userId}:${row.balance}` },
        entries: [
          { accountId: row.accountId, direction: 'debit', amount: row.balance },
          { accountId: target.ledgerAccountId, direction: 'credit', amount: row.balance },
        ],
        metadata: { user: row.userId, request: options.requestId },
      });
      if (!result.replayed) {
        moved += 1;
        total += row.balance;
      }
    } catch (error) {
      logger.error('legacy pay migration failed for a user', { userId: row.userId, error });
      failed.push(row.userId);
    }
  }
  logger.info('legacy pay migration run', { requestId: options.requestId, moved, total, skipped: skipped.length, failed: failed.length });
  return { moved, totalKobo: total.toString(), skipped, failed };
}
