import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Logo, LogoMark } from '@/components/brand/logo';
import { AsideCard } from '@/components/home/aside-card';
import { QuickActions } from '@/components/home/quick-actions';
import { RecentActivity } from '@/components/home/recent-activity';
import { SetupChecklist } from '@/components/home/setup-checklist';
import { WalletCard } from '@/components/home/wallet-card';
import { PaymentMethodsCard } from '@/components/payment-methods/payment-methods-card';
import { AppearanceSetting } from '@/components/settings/appearance-setting';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Avatar } from '@/components/ui/avatar';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CopyButton, ShareButton } from '@/components/ui/copy-button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { BalanceSkeleton, ListSkeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';

export const metadata = { title: 'UI kit' };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="type-heading">{title}</h2>
      {children}
    </section>
  );
}

function ThemePreview({ theme, label }: { theme: 'light' | 'dark'; label: string }) {
  return (
    <section
      data-theme={theme}
      aria-label={`${label} theme preview`}
      className="space-y-8 rounded-card bg-background p-5 text-foreground"
    >
      <h2 className="type-heading">{label} theme</h2>
      <Section title="Brand">
        <div className="flex items-center gap-4">
          <LogoMark size={36} />
          <Logo size={36} />
        </div>
      </Section>
      <Section title="Navigation">
        <Segmented
          label="Activity filters"
          items={[
            { label: 'All', href: '/', active: true },
            { label: 'Paid', href: '/', active: false },
            { label: 'Pending', href: '/', active: false },
          ]}
        />
      </Section>

      <Section title="Amounts">
        <Card className="space-y-3 p-6">
          <AmountDisplay kobo={1250000n} size="lg" />
          <AmountDisplay kobo={125050n} size="xl" />
          <AmountDisplay kobo={85000n} size="md" sign="out" />
          <AmountDisplay kobo={300000n} size="md" sign="in" />
          <AmountDisplay kobo={1250000n} size="lg" hidden />
        </Card>
      </Section>

      <Section title="Naira glyph">
        <Card className="space-y-2 p-4">
          <p className="type-body">₦12,500.00 regular</p>
          <p className="type-body-strong">₦12,500.00 medium</p>
          <AmountDisplay kobo={1250000n} size="xl" />
        </Card>
      </Section>

      <div role="group" aria-label="Wallet card states" className="space-y-3">
        <WalletCard wallet={{ status: 'ok', balance: 2450000n }} walletUrl="/" />
        <WalletCard wallet={{ status: 'not_opened' }} walletUrl="/" />
        <WalletCard wallet={{ status: 'inactive' }} />
        <WalletCard wallet={{ status: 'unavailable' }} />
      </div>

      <Section title="Quick actions">
        <QuickActions features={{ cardTokenization: false, walletBalance: true, walletCheckout: false, send: true, request: true, scan: true, rewards: false }} />
      </Section>

      <Section title="Payment methods">
        <PaymentMethodsCard
          canAdd
          methods={[
            { id: 'preview-1', kind: 'card', title: 'Visa •••• 5438', expiry: 'Expires 08/28', needsAttention: false },
            { id: 'preview-2', kind: 'card', title: 'Mastercard •••• 7712', expiry: 'Expires 03/27', needsAttention: true },
          ]}
        />
        <PaymentMethodsCard canAdd={false} methods={[]} />
      </Section>

      <div role="group" aria-label="Recent activity states" className="space-y-4">
        <RecentActivity
          items={[
            {
              source: 'checkout',
              reference: 'SPY_PREVIEW1',
              title: 'Spurs Store',
              status: 'paid',
              label: 'Paid',
              amount: 85000n,
              createdAt: new Date('2026-11-29T13:14:00+01:00'),
              kind: 'out',
            },
          ]}
        />
        <RecentActivity items={[]} />
      </div>

      <div role="group" aria-label="Setup and help states" className="space-y-4">
        <SetupChecklist items={[{ label: 'Verify your email', href: '/' }]} />
        <AsideCard
          title="Your details"
          action={<Link href="/" className="inline-flex min-h-11 items-center">Manage in Spurs Accounts</Link>}
        >
          Your name and email come from your Spurs account.
        </AsideCard>
      </div>

      <Section title="Appearance">
        <Card className="p-4"><AppearanceSetting initial="system" /></Card>
      </Section>

      <Section title="Copy and share">
        <ListGroup>
          <ListRow
            title="Payment reference"
            subtitle="SPY_8K2M4Q"
            trailing={<CopyButton value="SPY_8K2M4Q" label="Copy payment reference" />}
          />
        </ListGroup>
        <ShareButton title="Payment receipt" text="Spurs Store payment SPY_8K2M4Q">
          Share receipt
        </ShareButton>
      </Section>

      <Section title="Buttons">
        <div className="space-y-3">
          <Button className="w-full" size="lg">Send ₦1,200.00</Button>
          <Button className="w-full" variant="secondary">Add money</Button>
          <Button className="w-full" variant="ghost">Sign out</Button>
          <Button className="w-full" variant="danger">Remove</Button>
          <Button className="w-full" loading>Sending</Button>
          <Button className="w-full" disabled>Disabled</Button>
        </div>
      </Section>

      <Section title="Inputs">
        <Input label="To" prefix="@" placeholder="ada_okafor" hint="Enter their Spurs Pay tag." />
        <Input label="To" prefix="@" defaultValue="nobody_here" error="We could not find that tag." />
      </Section>

      <Section title="List">
        <ListGroup>
          <ListRow
            leading={<Avatar name="Tunde Bello" seed="tunde_b" />}
            title="Tunde Bello"
            subtitle="Sent · 2:14 PM"
            trailing={<AmountDisplay kobo={85000n} sign="out" />}
            href="/"
          />
          <ListRow
            leading={<Avatar name="Ngozi Eze" seed="ngozi_e" />}
            title="Ngozi Eze"
            subtitle="Received · 9:02 AM"
            trailing={<AmountDisplay kobo={300000n} sign="in" />}
            href="/"
          />
          <ListRow
            leading={<Avatar name="Emeka Obi" seed="emeka_o" />}
            title="Emeka Obi"
            subtitle="Sent · Yesterday"
            trailing={<StatusBadge status="pending" />}
          />
        </ListGroup>
      </Section>

      <Section title="Avatars">
        <div className="flex flex-wrap gap-3">
          {['Ada Okafor', 'Tunde Bello', 'Ngozi Eze', 'Emeka Obi', 'Fatima Yusuf', 'Chidi Nwosu'].map((name) => (
            <Avatar key={name} name={name} />
          ))}
          <Avatar name="Ada Okafor" decorative={false} />
        </div>
      </Section>

      <Section title="Status">
        <div className="flex flex-wrap gap-2">
          <StatusBadge status="success" />
          <StatusBadge status="pending" />
          <StatusBadge status="failed" />
        </div>
      </Section>

      <Section title="Banners">
        <Banner
          tone="info"
          action={<Link href="/" className="inline-flex min-h-11 items-center">Verify</Link>}
        >
          Verify your email to send money.
        </Banner>
        <Banner tone="warning">This transfer is above your per-transfer limit.</Banner>
        <Banner tone="danger">This person cannot receive money right now.</Banner>
      </Section>

      <Section title="Empty state">
        <Card>
          <EmptyState icon={Clock} action={<Link href="/" className="inline-flex min-h-11 items-center">Add money</Link>}>
            No activity yet. Add money to get started.
          </EmptyState>
        </Card>
        <Card>
          <EmptyState icon={Clock}>No payment methods yet.</EmptyState>
        </Card>
      </Section>

      <Section title="Loading">
        <Card><BalanceSkeleton /></Card>
        <ListSkeleton />
      </Section>
    </section>
  );
}

export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <main className="mx-auto max-w-md space-y-8 px-5 py-8">
      <PageHeader title="UI kit" description="Component states and keyboard focus preview." />
      <ThemePreview theme="light" label="Light" />
      <ThemePreview theme="dark" label="Dark" />
    </main>
  );
}
