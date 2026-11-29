import 'server-only';
import { rateLimit } from '@/lib/rate-limit';
import { route } from '@/lib/request';
import { authenticateService } from './auth';
import type { ServiceCaller } from './types';

type ServiceHandler<C> = (
  request: Request,
  context: C & { requestId: string; caller: ServiceCaller },
) => Promise<Response> | Response;

/** Bearer-only. Cookies are never read, so CSRF does not apply and a browser session can never reach these routes. */
export function serviceRoute<C = unknown>(handler: ServiceHandler<C>) {
  return route<C>(async (request, context) => {
    const caller = await authenticateService(request);
    await rateLimit('service_client', caller.clientId);
    const response = await handler(request, { ...context, caller });
    response.headers.set('cache-control', 'no-store');
    return response;
  });
}
