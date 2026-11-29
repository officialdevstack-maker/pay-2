export const RECONCILE = {
  /** Don't second-guess a webhook that is probably still on its way. */
  minAgeSeconds: 2 * 60,
  /** A wallet attempt stuck in `unknown` is settled against the ledger after this long. */
  walletUnknownAgeSeconds: 5 * 60,
  /** Report thresholds for alarms. */
  stuckAfterSeconds: 30 * 60,
} as const;
