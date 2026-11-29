import 'server-only';
import type { FeatureFlags } from '@/config/features';
import { listActivity, type ActivityItem } from '@/modules/activity';
import { listPaymentMethods, type PaymentMethodView } from '@/modules/payment-methods';
import { getWalletBalance, type WalletBalanceResult } from '@/modules/wallet-client';
import { getPayPolicyConfig } from '@/server/admin-config';

export interface HomeData {
  features: FeatureFlags;
  wallet: WalletBalanceResult;
  methods: PaymentMethodView[];
  activity: ActivityItem[];
}

export async function getHomeData(user: { id: string; sub: string }): Promise<HomeData> {
  const { features } = await getPayPolicyConfig();
  const [methods, activity, wallet] = await Promise.all([
    listPaymentMethods(user.id),
    listActivity(user.id, 'all', 5),
    getWalletBalance({ sub: user.sub, enabled: features.walletBalance }),
  ]);
  return { features, wallet, methods, activity };
}
