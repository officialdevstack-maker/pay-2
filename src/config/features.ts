/**
 * Keep each capability off until its route and service contract are ready.
 * The Admin flag controls visibility; it does not create missing functionality.
 */
export const FEATURES = {
  cardTokenization: false,
  walletBalance: false,
  walletCheckout: false,
  send: false,
  request: false,
  scan: false,
  rewards: false,
} as const;

export type FeatureName = keyof typeof FEATURES;
export type FeatureFlags = Record<FeatureName, boolean>;
