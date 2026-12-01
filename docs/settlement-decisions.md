# Settlement, fees and refunds: decisions

Status: core launch decisions recorded. Settlement and payout implementation remains blocked on provider payout documentation and legal terms.

## Decided inputs

| # | Decision | Chosen value | Owner | Date |
| --- | --- | --- | --- | --- |
| 1 | Settlement destination | One verified bank account per merchant, with admin-approved name enquiry and a 24-hour cooling-off period after destination changes | Product | 2026-11-29 |
| 2 | Settlement schedule | On demand for launch; one open settlement per merchant, with minimum and per-merchant ceilings | Product | 2026-11-29 |
| 3 | Checkout fee | 250 basis points (2.5%) plus no flat fee | Product | 2026-11-29 |
| 3 | Payout charges | Pay absorbs payout provider charges | Product | 2026-11-29 |
| 5 | Refund fee treatment | Pay keeps the fee on refunded payments | Product | 2026-11-29 |
| 5 | Holding period | 1 day, pending further policy review | Product | 2026-11-29 |
| 2 | Minimum payout | 100,000 kobo (`N1,000`) | Product | 2026-11-29 |

## Structure decisions

- Fees are deducted at payment time. The checkout session stores the fee basis points, flat fee, fee amount and net merchant amount at creation.
- External and Spurs merchants have one stored, verified settlement destination. Destination changes require separate approval and a 24-hour cooling-off period.
- Launch payouts are requested on demand. A merchant may have only one open settlement, and requests below `N1,000` or above configured ceilings are blocked.
- Refund policy, full-refund-only behavior and post-payout handling remain the recommendations in the draft decision record.
- Settlement lifecycle, reconciliation and the provider adapter remain open until provider documentation and destination requirements are available.

## Open

- Provider payout API, cut-offs, limits and webhook samples
- Customer refund window and post-payout legal terms
- Per-merchant fee overrides and settlement controls
