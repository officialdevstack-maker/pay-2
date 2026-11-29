import { internalAdminRoute } from '@/modules/admin/internal-route';
import { getReconciliationReport } from '@/modules/reconciliation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = internalAdminRoute(async () => Response.json(await getReconciliationReport()));
