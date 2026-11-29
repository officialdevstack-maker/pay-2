import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RotateCodeButton } from '@/components/receive/rotate-code-button';
import { Banner } from '@/components/ui/banner';
import { Card } from '@/components/ui/card';
import { CopyButton, ShareButton } from '@/components/ui/copy-button';
import { ListGroup } from '@/components/ui/list-group';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page-header';
import { qrSvg } from '@/lib/qr';
import { requireUser } from '@/modules/identity';
import { getReceiveCode } from '@/modules/receive';
import { getPayPolicyConfig } from '@/server/admin-config';

export default async function ReceivePage() {
  const user = await requireUser();
  const { features } = await getPayPolicyConfig();
  if (!features.scan) notFound();
  const code = await getReceiveCode(user.id);

  return (
    <div className="space-y-6 pt-2">
      <PageHeader
        title="Your code"
        description="Let someone scan this to send you money."
        back={{ href: '/scan', label: 'Scan QR' }}
      />
      {code ? (
        <>
          <Card className="space-y-4 p-6">
            <div
              role="img"
              aria-label={`QR code for @${code.tag}`}
              className="mx-auto aspect-square w-full max-w-64 overflow-hidden rounded-control bg-white [&>svg]:size-full"
              dangerouslySetInnerHTML={{ __html: await qrSvg(code.url) }}
            />
            <div className="text-center">
              <p className="type-body-strong">{code.name}</p>
              <p className="type-body-sm text-muted">@{code.tag}</p>
            </div>
          </Card>
          <ListGroup>
            <ListRow
              title="Link"
              subtitle={code.url}
              trailing={<CopyButton value={code.url} label="Copy link" />}
            />
          </ListGroup>
          <ShareButton title="Pay me on Spurs Pay" text={code.url}>
            Share link
          </ShareButton>
          <p className="type-body-sm text-muted">
            Scanning shows your name and tag. It never moves money. The sender still reviews the amount and
            approves it in Spurs Wallet.
          </p>
          <RotateCodeButton />
        </>
      ) : (
        <Banner
          tone="info"
          action={<Link href="/settings/tag?returnTo=/receive" className="inline-flex min-h-11 items-center">Choose tag</Link>}
        >
          Set a Spurs tag to get a code that people can scan.
        </Banner>
      )}
    </div>
  );
}
