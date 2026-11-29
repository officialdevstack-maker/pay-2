# Settlement, fees and refunds: decisions

Status: partial decisions recorded. Build the fee posting and snapshot first; settlement and payout work remains blocked on provider and legal/business inputs.

## Decided inputs

| # | Decision | Chosen value | Owner | Date |
| --- | --- | --- | --- | --- |
| 3 | Checkout fee | 250 basis points (2.5%) plus no flat fee | Product | 2026-11-29 |
| 3 | Payout charges | Pay absorbs payout provider charges | Product | 2026-11-29 |
| 5 | Refund fee treatment | Pay keeps the fee on refunded payments | Product | 2026-11-29 |
| 5 | Holding period | 1 day, pending further policy review | Product | 2026-11-29 |
| 2 | Minimum payout | 100,000 kobo (`N1,000`) | Product | 2026-11-29 |

## Structure decisions

- Fees are deducted at payment time. The checkout session stores the fee basis points, flat fee, fee amount and net merchant amount at creation.
- Refund policy, full-refund-only behavior and post-payout handling remain the recommendations in the draft decision record.
- Payout destination, payout schedule, settlement lifecycle, reconciliation and the provider adapter remain open until provider documentation and destination requirements are available.

## Open

- Settlement destination and cooling-off period
- Daily versus on-demand payout schedule
- Provider payout API, cut-offs, limits and webhook samples
- Customer refund window and post-payout legal terms
- Per-merchant fee overrides and settlement controls
