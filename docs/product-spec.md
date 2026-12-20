# Spurs Pay: product spec

Status: feature scope is a Google Pay-inspired consumer payments hub for Spurs and approved merchants. Wallet owns the customer experience, PIN screens and product rules; Pay hosts the `wallet`-product ledger behind its service API. Transfer/QR/rewards service contracts, bank-account linking, and card-provider treatment remain open decisions.

## 1. What Spurs Pay is

Spurs Pay is a consumer payments hub and payment service for Spurs products and approved outside merchants. Customers can see their Spurs Wallet balance, send or request money, scan or show payment QR codes, pay merchants, manage payment methods, and review activity and rewards. Pay can also host checkout for Spurs-owned products and approved merchants.

Spurs Wallet owns the customer experience, PIN screens and product rules. Pay hosts the `wallet`-product ledger behind its authenticated service API, has no customer-facing balance of its own, and retires the legacy `product='pay'` wallet only after data reconciliation. A customer-facing Add money flow in Pay must use the Wallet funding contract.

The first release serves Spurs products and approved external merchants. Spurs products use a private authenticated integration; external merchants use managed onboarding, scoped API credentials, signed payment webhooks, and settlement to their merchant accounts. Self-service merchant onboarding is not required for v1.

## 2. Who it is for

| Person | Situation | What they need from the app |
| --- | --- | --- |
| **Customer** | Uses Pay on a phone or desktop | Check Wallet funds, send/request money, scan/pay, manage methods, and understand every payment outcome |
| **Wallet customer** | Adds funds to Spurs Wallet from the Wallet service | Funding instructions and a confirmed result in Wallet; Pay supplies the payment service behind the flow |
| **Spurs product team** | Starts a purchase for a customer | A private, authenticated checkout contract and a reliable final payment status |
| **External merchant** | Integrates checkout for its customers | Secure API credentials, clear integration guidance, signed payment notifications, and predictable settlement |

Primary device: mid-range Android over variable mobile data. Secondary: desktop browser. Design and test for that order.

## 3. Product principles

1. **Money is never ambiguous.** Every amount shows currency and exact kobo where it matters. The customer sees the merchant and amount before authorising.
2. **Fewer decisions.** One primary action per screen. Defaults are right most of the time.
3. **Honest state.** A payment is not successful until the server confirms it. An unknown outcome stays pending while Pay checks the same idempotent attempt.
4. **Errors are directions.** Each error says what happened and what to do next.
5. **Security that people can see.** Authentication, Wallet authorisation, and card authentication are explicit parts of checkout.
6. **Spurs, not a vendor.** The customer never learns which payment provider is underneath (section 11).
7. **One balance owner.** Spurs Wallet owns the customer experience and product rules; Pay hosts the authoritative `wallet`-product ledger behind the service API. Wallet authorization is handed off from the Wallet service, and Pay never collects or exposes its PIN.

## 4. Scope for v1

### In

- Sign in and out with Spurs Accounts
- Home with the available Spurs Wallet balance, clear money actions, recent activity, and rewards summary
- Wallet balance and funding actions through Spurs Wallet APIs; Wallet remains the source of truth
- Send and request money using an agreed Wallet/transfer contract
- Scan or show QR codes for person-to-person and merchant payments
- Merchant checkout for Spurs products and approved external merchants, including a QR-launched flow where supported
- Payment methods: Spurs Wallet, tokenized saved cards, and verified bank accounts; bank transfer remains available where supported
- Activity, details, and receipts for supported Pay actions, with authoritative status from their owning service
- Rewards summary and history from the agreed rewards source
- Managed external merchant onboarding, scoped API credentials, signed payment webhooks, and settlement
- Settings for Spurs account details, appearance, security information, and sign out
- Authenticated APIs for Wallet funding, balance, authorization, and reconciliation

### Out for the first web release

- A Pay-owned customer balance, ledger, or PIN; Spurs Wallet owns these
- Contactless NFC tap-to-pay; requires a native-app and payment-network/tokenization phase
- Airtime, data, and bill payments
- Self-service merchant onboarding or a merchant dashboard
- Withdrawals from a Pay-owned balance
- Any QR or rewards flow without a verified service contract and server-side status

Existing transfer, recipient, QR, and wallet code may be reused only after its contracts and security are verified against this product direction. Existing code does not by itself make a flow production-ready.

Rule: **do not show disabled buttons for unbuilt features.** A capability appears in navigation only when its route and service contract work.

## 5. Information architecture

```
Home                    /
Send                    /send
Request                 /request
Scan / pay by QR        /scan
Payment methods         /payment-methods
Activity                /activity
  Payment detail        /activity/[reference]
Rewards                 /rewards
Settings                /settings
Hosted checkout         /checkout/[id]
```

The app is organized around Home, Pay actions, Activity, and Rewards, with payment methods and settings always reachable. The exact mobile navigation can be tuned during the redesign. A tab appears only when its route exists. Checkout is opened by an authorized Spurs product, approved merchant, or verified QR and is not a navigation tab.

Auth routes (`/auth/*`, `/signed-out`) are outside the app shell and stay minimal. Wallet funding starts in Wallet and calls Pay's service API; it does not navigate to a Pay add-money page.

## 6. Core flows

### 6.1 Sign-in and setup

1. The customer app uses Spurs Accounts and maps the Accounts subject to its customer record. Whether an external merchant's checkout requires a Spurs Account or supports guest card checkout remains open in section 13.
2. Pay must not create a `product='pay'` user wallet as part of the new product model. Existing Pay-product wallets are legacy data and need a migration/retirement plan before their code or records are removed.
3. Home shows a Wallet balance only when fetched from the authenticated Wallet API. If Wallet is unavailable, show an explicit unavailable state, never a cached or fabricated amount.
4. Send, request, QR, and funding actions depend on the Wallet/transfer contracts in section 13. Do not show a fake linked/ready state or collect a Wallet PIN in Pay.

### 6.2 Home

1. Show the available Spurs Wallet balance with clear ownership and a hide-balance control; the amount comes from Wallet.
2. Make Send, Request, and Scan/Pay by QR easy to reach. Add money starts a Wallet-owned funding flow.
3. Show recent activity across supported Pay actions with a **See all** link to Activity.
4. Include payment-method and rewards summaries only when their data contracts are live. Do not show fake balances, rewards, people, or transaction activity.

### 6.3 Payment methods

- Spurs Wallet is the balance owner and payment source. Pay displays only a current balance returned by Wallet and sends money actions to Wallet through the agreed contract.
- Saved cards are represented by provider tokens and safe display metadata (for example, network and last four). Never store or return PAN, CVV, or raw authentication data.
- Bank accounts may be linked only through a verified account-ownership flow. A bank transfer is a payment option, not proof that an account is linked.
- Adding/removing a card or bank account requires explicit confirmation, secure tokenization/verification, and clear success or failure state. Provider-specific UI treatment is subject to section 13.

### 6.4 Hosted checkout

```
Spurs product or approved merchant → authenticated checkout session → customer chooses method
    → Wallet authorization | tokenized card payment | bank transfer
    → server-confirmed result → merchant reads final status or receives a signed webhook
```

- Only a registered Spurs product or approved external merchant can create a checkout session. Spurs products use a private authenticated integration. External merchants use scoped, revocable API credentials; secrets are shown only at creation and never logged or returned in checkout responses.
- Spurs products poll `GET /api/merchant/checkout-sessions/{reference}` with an Accounts-issued token. Pay derives the caller's `client_id` from token introspection, maps it to `merchants.client_id`, and scopes the lookup to that merchant.
- A session contains its merchant identity, amount, currency, reference, status, expiry, and selected method where applicable. The server validates the merchant and amount; never trust a client-supplied success, merchant identity, or price.
- `/checkout/[id]` shows the verified merchant name, amount, and available methods. The customer confirms the payment before money moves.
- QR-launched merchant checkout resolves a server-created, signed or otherwise unguessable payment request. A QR code never authorizes payment by itself; the customer sees and confirms the verified merchant and amount.
- The first authenticated customer to open a session is bound to it; later customers cannot take it over. Each session has at most one active payment attempt, and an unknown attempt must be resolved before another method can start.
- Checkout sessions currently expire after 60 minutes for all methods; this is a placeholder to confirm before launch. An active payment attempt remains pending beyond `expires_at`. Late bank-transfer funds without an active attempt go to suspense.
- Wallet authorization must use the Wallet service as the source of truth for Wallet funds. Pay and Wallet must agree on one atomic, idempotent debit/authorization path before Wallet checkout is implemented.
- Card data is entered only through an approved tokenized/embedded provider flow. Pay must not receive raw card credentials. The provider-brand conflict must be resolved before shipping the card form.
- Bank transfer shows the account details associated with the checkout and remains pending until a verified event confirms payment. A timeout is not a decline.
- A completed payment posts a balanced `payment` transaction to the merchant's ledger account. Retries reuse the same idempotency key. Corrections use linked reversal entries, never edits.
- The merchant reads or receives the server-confirmed final status. External webhook delivery is signed, retried idempotently, and does not change payment state if delivery fails. The internal Spurs product polling contract is authenticated and read-only.
- Settlement moves only reconciled merchant funds to the merchant's configured destination, with an auditable ledger trail and clear pending/paid/failed status.

### 6.5 Send and request

- Pay presents the flow, but Wallet/transfer services remain authoritative for recipients, limits, authorization, posting, and final status.
- Resolve recipients through an approved identifier contract. Do not assume legacy Pay `@tag` records are current or expose account enumeration.
- Confirm recipient identity and amount before authorization. Use idempotency keys and prevent duplicate submissions.
- Wallet owns PIN setup and verification. Pay must use a secure Wallet authorization handoff; it must not collect or verify the Wallet PIN itself.
- A request is not a transfer. Clearly label requested, accepted, declined, cancelled, and expired states; never debit until the payer explicitly authorizes.

### 6.6 QR payments

- A QR code identifies a recipient or server-created merchant request; it is not proof of payment.
- Validate the QR server-side, show the verified recipient/merchant and amount, and require explicit confirmation before moving money.
- Support display/share of receive QR only when the receiving service can resolve it safely. Avoid placing personal or secret account data in the QR payload.
- Handle expired, malformed, altered, and already-paid requests explicitly.

### 6.7 Wallet funding through Pay

1. The customer starts funding from Pay or Wallet.
2. Pay requests a funding operation through Wallet's authenticated service API, using a server-mapped Wallet product.
3. Pay initiates the provider operation and processes verified provider events idempotently.
4. Wallet alone credits the balance and presents the authoritative funding status. Pay may display the status returned by Wallet.
5. Pay never keeps a parallel Wallet balance or treats a provider callback as a Wallet credit without the agreed Wallet contract.

### 6.8 Rewards

- Show only rewards and cashback returned by the agreed rewards source; identify whether they are pending, available, or redeemed.
- Do not imply a reward is spendable cash unless its source contract confirms redemption and settlement.
- Rewards redemption, expiry, and reversal must be explicit and auditable before the UI offers a redeem action.

### 6.9 Activity and payment detail

- Activity includes merchant payments, completed transfers, requests, and Wallet ledger events mirrored from Wallet. Wallet remains the source of truth for balances and crypto settlement; Pay-2 stores the unified activity history only. Rewards appear when Wallet records them in its ledger.
- Each entry shows its type, counterparty/merchant, amount, state, and time in Africa/Lagos.
- A detail/receipt shows the authoritative reference and status. Provider references and raw provider descriptions are never shown.
- A mixed activity feed must not imply all items share one ledger or settlement state. Wallet activity is an idempotent mirror and never changes either app's balance ledger.

### 6.10 Settings

- Name and email come from Spurs Accounts and are read-only here, with a link to manage them in Accounts.
- Appearance and sign out live in Settings.
- Wallet owns Wallet PIN setup and recovery. Pay must not offer a Pay PIN setting. The authorization handoff for a Wallet checkout remains open.

## 7. Business rules the UI must respect

| Rule | Value | Source |
| --- | --- | --- |
| Currency | NGN for the initial release | ledger |
| Storage | integer kobo | `src/lib/money.ts` |
| Checkout amount | Server supplied by an authenticated/credentialed merchant; immutable after session creation | Checkout contract to define |
| Merchant | Spurs-owned products and approved external merchants | Product decision, 2026-11-16 |
| Payment methods | Wallet, tokenized card, bank transfer | Checkout contract |
| Payment status | Server-confirmed; pending remains pending until reconciled | Checkout state machine to define |
| Idempotency | Required for session creation and every money-changing attempt | Existing ledger idempotency; checkout API to define |
| Wallet balance and PIN | Owned by Spurs Wallet; Pay may display balance only from Wallet API | Wallet service contract |
| Card data | Token only in Pay; no raw PAN/CVV in Pay storage or logs | Provider integration and security review |
| Reference | Our `SPY_` format; never the provider reference | `src/lib/ids.ts` |

Do not hard-code amount, status, fee, reward, balance, recipient, or method availability in components. Read them from the authenticated service/API contract. Each activity item must retain its owning service and authoritative reference.

## 8. Checkout errors and outcomes

The checkout contract must define stable `AppError` codes before the UI is built. Reuse shared errors where their meaning matches; do not reuse P2P-specific recipient or transfer errors for checkout.

| Outcome | Treatment |
| --- | --- |
| Invalid, unknown, or expired session | Explain that checkout is no longer available; provide a safe return to the requesting Spurs product |
| `CHECKOUT_NOT_FOUND` | Show a safe not-found state and return the merchant to its configured URL. |
| `MERCHANT_NOT_FOUND` | Treat as a forbidden checkout client; do not expose the internal lookup path. |
| `MERCHANT_UNAVAILABLE` | Explain the merchant cannot take payments right now and keep the customer on a safe return path. |
| `CHECKOUT_UNAVAILABLE` | Explain that this checkout is no longer available and offer a safe return to the merchant. |
| `CHECKOUT_CANCELLED` | Explain that the checkout was cancelled and offer a return to the merchant. |
| `SCAN_INVALID` | Explain that the code is not a Spurs payment and keep the customer on `/scan` with a safe paste retry. |
| `TAG_REQUIRED` | Explain that the customer needs a Spurs tag before they can create or share a receive code. |
| `INVALID_TAG` | Explain the tag shape or reserved-name rule that failed and keep the customer in the tag form. |
| `TAG_TAKEN` | Explain that another customer already holds the tag and let them enter a different tag. |
| `TAG_ALREADY_SET` | Explain that the customer's permanent tag is already set and return to the tag page or previous safe destination. |
| `INTENT_NOT_FOUND` | Keep the customer in the Send flow and explain that the transfer could not be found. |
| `INTENT_UNAVAILABLE` | Explain that the transfer is cancelled, expired or already sent. Do not start a duplicate transfer. |
| Wallet unavailable or insufficient | Do not debit; offer another available payment method |
| Card authentication/decline | Show a plain, provider-neutral explanation and allow a safe retry or another method |
| Bank transfer awaiting confirmation | Show the transfer instructions and pending state; do not claim success |
| Provider/network timeout | Show "We couldn't confirm this payment yet." Keep the same attempt and check status; do not offer a duplicate payment |
| Replayed request | Return the original result for the same key |
| Idempotency mismatch | Treat as a bug; do not make a second payment |
| Suspended or unverified account | Explain the restriction and the action needed before checkout |
| Unknown internal error | Show a request identifier and retry only when the outcome is safe to retry |

## 9. States every screen must handle

| State | Requirement |
| --- | --- |
| Loading | Skeleton that matches the final layout. No spinners on full pages |
| Empty | Says what belongs here and offers the next valid action |
| Error | Uses the checkout/API error catalogue, with a safe retry where possible |
| Offline | Keep safe cached information visible; do not claim a payment failed or succeeded |
| Pending | Explain what is being confirmed and prevent a duplicate payment |
| Blocked | Explain suspension, account verification, or unavailable method and offer the fix |
| Success | One clear server-confirmed receipt, then a return to the Spurs product |

## 10. Security and trust in the experience

- Checkout sessions are created only by authenticated Spurs products or approved external merchants with scoped credentials. The customer cannot change merchant identity, amount, or currency in the browser.
- External merchant credentials are scoped, revocable, rotated safely, and never exposed to customer-facing clients. Webhook secrets and payment events are verified, replay-protected, and redacted from logs.
- Bind checkout access to the intended customer/session and expire it. Avoid putting credentials or payment secrets in URLs.
- The Wallet service owns Wallet balance and PIN verification. Pay must not read Wallet's database or collect a Wallet PIN until the agreed authorization design explicitly requires a safe, scoped handoff.
- Transfers, funding, QR payments, and rewards use their owning service as the source of truth; Pay does not write directly to Wallet or rewards ledgers.
- QR payloads are treated as untrusted input. Verify them server-side, render the resolved recipient and amount from trusted data, and require explicit authorization.
- Card entry uses tokenization/hosted fields approved for the integration. Raw PAN/CVV must not enter Pay APIs, logs, analytics, or storage.
- The server is the sole authority for payment status. The browser never posts a success state.
- Every money mutation is idempotent. Verify provider events, deduplicate them, and reconcile unknown outcomes.
- Receipts use our `SPY_` reference. Never expose provider references.

## 11. Provider secrecy in the UI

The payment provider must never be visible. For the UI that means:

- No provider logos, colours, names or URLs in any asset, page title, alt text, error, receipt or email.
- Card UI must use tokenized/embedded fields that do not expose provider branding, or a deliberate documented exception must be approved before release.
- Bank/account names returned by a provider are shown only after a check that they do not contain a vendor brand.
- Error messages are ours. Raw provider text never reaches the screen.
- `npm run check:leaks` must pass after every UI change.

## 12. How we will know it works

Track these once analytics exist. Aim for direction, not vanity.

- Checkout completion rate: session opened → server-confirmed success
- Send/request completion and failure rate, with duplicate-transfer rate
- QR scan → verified payment confirmation rate
- Payment-method selection and completion rate, by method
- Pending/unknown-outcome rate and time to final resolution
- Duplicate-payment and reversal rate
- Wallet funding completion rate, measured by Wallet's own user experience
- Reward earned, redeemed, expired, and reversed states, measured against the rewards source
- Support contacts about "where is my payment" or "where is my money"

## 13. Open decisions that affect the UI and architecture

| Decision | Why it matters |
| --- | --- |
| Wallet debit source of truth: Pay calls Wallet, or Wallet authorizes/debits through a Pay contract | Resolved: Pay hosts the `wallet`-product ledger and Wallet authorizes debit through the Pay service contract |
| Wallet PIN entry and verification handoff | Resolved: Wallet collects the PIN and submits it to Pay; Pay verifies it only inside the service endpoint |
| Wallet read/action API for Pay home, funding, transfers, and requests | Defines freshness, outages, authorization, idempotency, and which actions Wallet permits |
| Transfer recipient identifiers and request lifecycle | Avoids account enumeration and defines pending, accepted, declined, and expired requests |
| QR payload format, trust boundary, and merchant/recipient resolution | Resolved: merchant QR is `/checkout/{session-id}` and person receive QR is `/q/{128-bit-token}`; both resolve server-side |
| Rewards source, eligibility, redemption, expiry, and reversal | Prevents Pay from showing or redeeming fictitious or non-spendable rewards |
| Bank-account linking and ownership verification | Required before Pay can present a bank account as a saved payment method |
| External checkout customer identity: Spurs Account required or guest card checkout | Determines account creation, saved-card access, Wallet availability, and checkout session binding |
| Provider card form: unbranded embedded tokenization or an approved branding exception | Determines whether the card method can satisfy provider secrecy |
| Checkout result delivery for external merchants: signed webhook/callback details | Stage 1 uses authenticated status polling; external merchants need trusted, retryable delivery without duplicate side effects |
| External merchant onboarding, due diligence, credential lifecycle and webhook configuration | External access must be approved, scoped, revocable, and supportable |
| Merchant account mapping, settlement schedule, fees, refunds and reconciliation | Resolved: fees are 2.5% paid at checkout with no flat fee, merchants use one verified bank destination, launch payouts are on-demand with a 1-day hold and N1,000 minimum, and full refunds only are supported |
| Funding-account and card top-up API contract for Wallet | Defines product mapping, authorization, idempotency, and how provider events credit Wallet |
| Real provider, fee schedule, limits, and confirmation of the 60-minute payment expiry | These affect eligibility, copy, and pending states |
