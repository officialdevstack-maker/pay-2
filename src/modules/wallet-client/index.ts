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

export type FundsCheck =
  | { status: 'sufficient' }
  | { status: 'insufficient'; balance: bigint }
  | { status: 'unknown' };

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

/** Advisory only. Unreadable balances fall through to the authoritative Wallet approval. */
export async function checkWalletFunds({ userId, amount }: { userId: string; amount: bigint }): Promise<FundsCheck> {
  const result = await getWalletBalance({ userId, enabled: true });
  if (result.status !== 'ok') return { status: 'unknown' };
  return result.balance >= amount ? { status: 'sufficient' } : { status: 'insufficient', balance: result.balance };
}
