import { AtSign, CreditCard, ExternalLink } from 'lucide-react';
import { cookies } from 'next/headers';
import { AppearanceSetting } from '@/components/settings/appearance-setting';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { parseTheme, THEME_COOKIE } from '@/config/theme';
import { env } from '@/env';
import { requireUser } from '@/modules/identity';
import { getTag } from '@/modules/profile';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const user = await requireUser();
  const label = user.name ?? user.email ?? 'Your account';
  const accountsUrl = new URL(env.ACCOUNTS_ISSUER).origin;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const tag = await getTag(user.id);

  return (
    <div className="space-y-6 pt-2">
      <PageHeader title="Settings" description="Your name and email are managed in Spurs Accounts." />

      <Card className="p-4">
        <div className="flex items-center gap-3">
          <ProfileAvatar name={label} seed={user.sub} picture={user.picture} size={48} />
          <div className="min-w-0">
            <p className="type-body-strong truncate">{label}</p>
            {user.name && user.email ? <p className="type-body-sm truncate text-muted">{user.email}</p> : null}
          </div>
        </div>
      </Card>

      <ListGroup>
        <ListRow
          leading={<AtSign aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
          title="Spurs tag"
          subtitle={tag ? `@${tag}` : 'Choose a tag so people can find you'}
          href="/settings/tag"
        />
        <ListRow
          leading={<CreditCard aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
          title="Payment methods"
          subtitle="Cards and bank transfer"
          href="/payment-methods"
        />
        <ListRow
          title="Manage in Spurs Accounts"
          href={accountsUrl}
          external
          trailing={<ExternalLink aria-hidden="true" size={20} strokeWidth={1.75} className="text-muted" />}
        />
      </ListGroup>

      <Card className="p-4">
        <AppearanceSetting initial={theme} />
      </Card>

      <form action="/auth/logout" method="post">
        <Button type="submit" variant="ghost" className="w-full justify-start px-3 text-primary">
          Sign out
        </Button>
      </form>
    </div>
  );
}
