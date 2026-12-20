import 'server-only';
import { AppError } from '@/lib/errors';
import { listActivity as listUserActivity } from '@/modules/activity';
import { provisionUser } from './users';
import type { ServiceCaller } from './types';

export async function listUnifiedWalletActivity(
  caller: ServiceCaller,
  sub: string,
  limit: number,
) {
  if (caller.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'Only the Wallet service can read unified Wallet activity.', 403);
  }
  const user = await provisionUser(sub);
  const items = await listUserActivity(user.id, 'all', limit);
  return {
    items: items.map((item) => ({
      source: item.source,
      reference: item.reference,
      title: item.title,
      status: item.status,
      label: item.label,
      direction: item.kind ?? null,
      amountMinor: item.amount.toString(),
      asset: item.currency ?? 'NGN',
      decimals: item.decimals ?? 2,
      description: 'description' in item ? item.description : null,
      createdAt: item.createdAt.toISOString(),
    })),
  };
}
