import 'server-only';
import { env } from '@/env';
import { AppError } from '@/lib/errors';
import { getAdminPayConfig } from '@/server/admin-config';
import type { PaymentProvider } from './types';

export type { IdentityField, PaymentCheck, PaymentProvider, ProviderEvent, ProviderEventType } from './types';
export { mapProviderError, ProviderError } from './errors';
export { isBrandSafe } from './brand';

export async function getEnabledProviderIds(): Promise<Array<'flutterwave' | 'paymentpoint'>> {
  const config = await getAdminPayConfig();
  const configured = (config.PAY_ENABLED_PROVIDERS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is 'flutterwave' | 'paymentpoint' =>
      value === 'flutterwave' || value === 'paymentpoint',
    );
  if (configured.length > 0) return [...new Set(configured)];
  const legacy = config.PAY_PROVIDER;
  return legacy === 'flutterwave' || legacy === 'paymentpoint' ? [legacy] : [];
}

export async function getProvidersForMethod(
  method: 'bank_transfer' | 'card' | 'ussd',
): Promise<Array<'flutterwave' | 'paymentpoint'>> {
  const config = await getAdminPayConfig();
  let assignments: Record<string, unknown> = {};
  try {
    assignments = JSON.parse(config.PAY_PROVIDER_METHODS ?? '{}') as Record<string, unknown>;
  } catch {
    throw new AppError('SERVICE_UNAVAILABLE', 'Payment method routing is not configured.', 503);
  }
  if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments)) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Payment method routing is not configured.', 503);
  }
  const enabled = await getEnabledProviderIds();
  return enabled.filter((provider) => {
    const methods = assignments[provider];
    return Array.isArray(methods) && methods.includes(method);
  });
}

/** Credentials and provider assignments are resolved from Admin's encrypted config store. */
export async function getProvider(providerId?: string): Promise<PaymentProvider> {
  const config = await getAdminPayConfig();
  const enabled = await getEnabledProviderIds();
  const provider = providerId ?? enabled[0] ?? config.PAY_PROVIDER ?? 'sandbox';

  if (provider !== 'sandbox' && enabled.length > 0 && !enabled.some((id) => id === provider)) {
    throw new AppError('SERVICE_UNAVAILABLE', 'This payment provider is not enabled.', 503);
  }

  if (provider === 'sandbox') {
    if (env.NODE_ENV === 'production') {
      throw new AppError('SERVICE_UNAVAILABLE', 'Payments are not configured.', 503);
    }
    return (await import('./mock')).mockProvider;
  }
  if (provider === 'flutterwave') {
    const secretKey = config.PAY_FLUTTERWAVE_SECRET_KEY ?? '';
    const webhookHash = config.PAY_FLUTTERWAVE_WEBHOOK_SECRET ?? '';
    if (!secretKey || !webhookHash) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Payment provider credentials are not configured.', 503);
    }
    const { createFlutterwaveProvider } = await import('./flutterwave');
    return createFlutterwaveProvider({ secretKey, webhookHash });
  }
  if (provider === 'paymentpoint') {
    const apiKey = config.PAY_PAYMENTPOINT_API_KEY ?? '';
    const apiSecret = config.PAY_PAYMENTPOINT_API_SECRET ?? '';
    const businessId = config.PAY_PAYMENTPOINT_BUSINESS_ID ?? '';
    const webhookSecret = config.PAY_PAYMENTPOINT_WEBHOOK_SECRET || apiSecret;
    if (!apiKey || !apiSecret || !businessId || !webhookSecret) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Payment provider credentials are not configured.', 503);
    }
    const { createPaymentPointProvider } = await import('./paymentpoint');
    return createPaymentPointProvider({ apiKey, apiSecret, businessId, webhookSecret });
  }

  throw new AppError('SERVICE_UNAVAILABLE', 'The configured payment provider is not supported.', 503);
}
