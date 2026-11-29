import { internalAdminRoute, internalAdminWriteRoute } from '@/modules/admin/internal-route';
import { listLegacyPayBalances, migrateLegacyPayBalances } from '@/modules/legacy-pay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = internalAdminRoute(async () => {
  const rows = await listLegacyPayBalances({ limit: 500 });
  return Response.json({
    count: rows.length,
    totalKobo: rows.reduce((sum, row) => sum + row.balance, 0n).toString(),
    items: rows.map((row) => ({ userId: row.userId, status: row.status, balanceKobo: row.balance.toString() })),
  });
});

export const POST = internalAdminWriteRoute('pay.approve', async (_request, { audit }) =>
  Response.json(await migrateLegacyPayBalances({ requestId: audit.requestId })),
);
