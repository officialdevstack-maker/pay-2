import { TagForm } from '@/components/settings/tag-form';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireUser } from '@/modules/identity';
import { safeReturnTo } from '@/modules/identity/return-to';
import { getTag } from '@/modules/profile';

export const metadata = { title: 'Spurs tag' };

export default async function TagPage({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const user = await requireUser();
  const { returnTo } = await searchParams;
  const next = safeReturnTo(returnTo === undefined ? '/settings' : returnTo);
  const tag = await getTag(user.id);

  return (
    <div className="space-y-6 pt-2">
      <PageHeader
        title="Spurs tag"
        description="People use your tag to send you money and to request money from you."
        back={{ href: '/settings', label: 'Settings' }}
      />
      {tag ? (
        <Card className="space-y-1 p-6">
          <p className="type-body-sm text-muted">Your Spurs tag</p>
          <p className="type-title">@{tag}</p>
          <p className="type-body-sm text-muted">Your tag is set and cannot be changed.</p>
        </Card>
      ) : (
        <TagForm next={next === '/' && returnTo === undefined ? '/settings' : next} />
      )}
    </div>
  );
}
