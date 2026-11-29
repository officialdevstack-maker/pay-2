import 'server-only';

export type WalletBalanceResult =
  | { status: 'disabled' }
  | { status: 'unavailable' }
  | { status: 'ok'; balance: bigint };

export async function getWalletBalance({
  enabled,
}: {
  sub: string;
  enabled: boolean;
}): Promise<WalletBalanceResult> {
  if (!enabled) return { status: 'disabled' };
  return { status: 'unavailable' };
}
