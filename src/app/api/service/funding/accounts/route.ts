import { ensureWalletFundingAccounts } from '@/modules/funding/accounts';
import { fundingAccountBody, parseBody, readJson, serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute(async (request, { caller }) => {
  const body = parseBody(fundingAccountBody, await readJson(request));
  const accounts = await ensureWalletFundingAccounts({
    clientId: caller.clientId,
    product: caller.product,
    ...body,
  });
  return Response.json({ accounts });
});
