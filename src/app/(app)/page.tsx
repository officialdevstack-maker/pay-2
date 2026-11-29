import Link from 'next/link';
import { AsideCard } from '@/components/home/aside-card';
import { QuickActions } from '@/components/home/quick-actions';
import { RecentActivity } from '@/components/home/recent-activity';
import { SetupChecklist, type SetupItem } from '@/components/home/setup-checklist';
import { WalletCard } from '@/components/home/wallet-card';
import { PaymentMethodsCard } from '@/components/payment-methods/payment-methods-card';
import { PageLayout } from '@/components/shell/page-layout';
import { env } from '@/env';
import { getHomeData } from '@/modules/dashboard';
import { requireUser } from '@/modules/identity';
import { getTag } from '@/modules/profile';

export default async function HomePage() {
  const user = await requireUser();
  const data = await getHomeData({ id: user.id });
  const tag = await getTag(user.id);
  const accountsUrl = new URL(env.ACCOUNTS_ISSUER).origin;

  const needsTag = !tag && (data.features.send || data.features.request || data.features.scan);
  const setup: SetupItem[] = [
    ...(user.emailVerified ? [] : [{ label: 'Verify your email', href: accountsUrl }]),
    ...(needsTag ? [{ label: 'Choose a Spurs tag', href: '/settings/tag?returnTo=/' }] : []),
  ];
  const attention = data.methods.filter((method) => method.needsAttention).length;

  return (
    <PageLayout
      aside={
        <>
          <AsideCard
            title="Pay faster"
            action={<Link href="/payment-methods" className="inline-flex min-h-11 items-center">View payment methods</Link>}
          >
            Save a card once, then pay at Spurs products and approved merchants in a few taps.
          </AsideCard>
          <AsideCard
            title="Your details"
            action={<a href={accountsUrl} className="inline-flex min-h-11 items-center">Manage in Spurs Accounts</a>}
          >
            Your name and email come from your Spurs account.
          </AsideCard>
        </>
      }
    >
      <h1 className="sr-only">Home</h1>

      <div className="space-y-8">
        <SetupChecklist items={setup} />
        <WalletCard wallet={data.wallet} walletUrl={env.WALLET_APP_URL || undefined} />
        <QuickActions features={data.features} />

        <section aria-labelledby="methods-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="methods-heading" className="type-title">
              Payment methods
            </h2>
            <Link href="/payment-methods" className="type-body-sm inline-flex h-11 items-center px-2 font-medium text-primary">
              Manage
            </Link>
          </div>
          {attention > 0 ? (
            <p className="type-body-sm text-muted">
              {attention === 1
                ? '1 payment method needs your attention. Fix it to keep using it at checkout.'
                : `${attention} payment methods need your attention. Fix them to keep using them at checkout.`}
            </p>
          ) : null}
          <PaymentMethodsCard methods={data.methods} canAdd={data.features.cardTokenization} />
        </section>

        <RecentActivity items={data.activity} />
      </div>
    </PageLayout>
  );
}
