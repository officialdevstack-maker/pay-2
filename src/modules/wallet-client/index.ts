import 'server-only';
import { logger } from '@/lib/logger';
import { getBalance } from '@/modules/ledger';
import { findWallet } from '@/modules/wallet';

export type WalletBalanceResult =
  | { status: 'disabled' }
  | { status: 'not_opened' }
  | { status: 'inactive' }
  | { status: 'unavailable' }
  | { status: 'ok'; balance: bigint };

/** Live read of the `wallet`-product ledger. Never cached and never creates a wallet. */
export async function getWalletBalance({ userId, enabled }: { userId: string; enabled: boolean }): Promise<WalletBalanceResult> {
  if (!enabled) return { status: 'disabled' };
  try {
    const wallet = await findWallet(userId, 'wallet');
    if (!wallet) return { status: 'not_opened' };
    if (wallet.status !== 'active') return { status: 'inactive' };
    return { status: 'ok', balance: await getBalance(wallet.ledgerAccountId) };
  } catch (error) {
    logger.error('wallet balance read failed', { error });
    return { status: 'unavailable' };
  }
}
