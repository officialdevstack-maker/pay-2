# Wallet and hub contract decisions

Status: proposed, for one decision session. Put this at `docs/wallet-contract-decisions.md`. When a decision is made, record it in the table at the bottom, update `product-spec.md` §13, and flip the matching feature flag only after its route ships.

These are the open items that block Send, Request, Scan QR, Add money, Rewards and the Home balance. Each has the options, a recommendation, and what it unlocks.

## 0. Who hosts the Wallet ledger (decide this first)

**The docs and the code disagree.** `product-spec.md` says Spurs Wallet is the sole balance and ledger owner and Pay never holds a balance. But the code that exists does the opposite:

- `modules/service/wallets.ts` serves Wallet's balance, PIN, transfers and activity from **Pay's database**, using `wallets.product = 'wallet'`.
- `walletPins` stores Wallet-product PIN hashes in Pay's database.
- `todo.md` Phase 6b lists "Wallet balance, PIN, transfer, payout, and activity" as Pay endpoints.
- Merchant ledger accounts also live in Pay's ledger.

So today Pay is the ledger service and Wallet is the UI. Every other decision depends on which of these is true.

A. Pay hosts the `wallet`-product ledger (current code)
B. Wallet hosts its own ledger

Wallet-paid checkout
One atomic ledger post: debit the wallet account, credit the merchant account, same DB transaction
Debit in Wallet's ledger and credit in Pay's ledger. Two systems, so you need a saga with holds, compensation and reconciliation

Balance on Home
A local read
A cross-service call with outage handling

Idempotency and double-spend
Already built and tested
Must be redesigned across two services

Cost
Reword the spec
Migrate data out of Pay, build a hold/capture contract, and run reconciliation

Risk
Pay holds customer money and PIN hashes, so it carries the security burden
Higher complexity and higher chance of a lost or duplicated payment

**Recommendation: A.** The atomic merchant payment is the strongest reason, since a cross-ledger payment is the hardest part of a payments system to get right. Under A, reword the spec to "Spurs Wallet owns the Wallet experience and product rules. Pay hosts the `wallet`-product ledger behind its service API. Pay has no customer-facing balance of its own, and `product='pay'` is retired."

If you choose B, the answers below change. Sections 1 to 3 would need a hold/capture API from Wallet, so tell me before building.

The rest of this doc assumes A.

## 1. Wallet read contract (balance on Home)

Under A, Pay reads its own ledger for the `wallet` product. No HTTP contract is needed.

Rules:

- Replace the stub in `modules/wallet-client` with a local, **read-only** lookup. Do not call `ensureWallet`, because Home must not create a wallet as a side effect. No wallet means the card is hidden, or shows "Open Spurs Wallet" linking to `WALLET_APP_URL`.
- No caching. A balance is read live on each Home render.
- A suspended or inactive wallet shows a plain blocked state, not a zero.
- Add a read-only `getBalanceForUser(userId, 'wallet')` in the ledger/wallet module. The service API keeps its own path.

Unlocks: flip `walletBalance`.

## 2. Wallet authorization at checkout (PIN handoff)

Options:

Option
How it works
Concern

a. Pay collects the PIN
Checkout shows a PIN pad and calls `verifyPin(user, 'wallet', pin)`
Contradicts the spec's "Pay never collects the Wallet PIN". It also puts PIN entry on a merchant-initiated page

b. Wallet collects the PIN
Pay redirects to a Wallet approval page. Wallet collects the PIN, then calls a Pay service endpoint to pay the session. Pay redirects the customer back
One redirect. Pay never sees the PIN

c. Signed approval token
Wallet signs a short-lived approval and the customer's browser carries it back to Pay
More moving parts, and token replay risk

**Recommendation: b.** It mirrors the existing service API: `transferFunds` already takes `{ fromSub, pin, idempotencyKey }` from Wallet.

Proposed endpoint, authenticated like the other `/api/service/*` routes:

```
POST /api/service/checkout/sessions/{id}/pay
Headers: Authorization (service token), Idempotency-Key
Body:    { sub, pin }            // product comes from the server-side client map, never the body
200/201: { payment: { reference, status } }
```

Server behaviour:

1. Check that the session's bound user matches `sub`, that it is open, and that it is unexpired.
2. Call `beginCheckoutAttempt` with method `wallet`.
3. Run `verifyPin` for the `wallet` product, then `assertCanSend`-style limits.
4. Post the payment through `settleSession`, with the idempotency key derived from the attempt.
5. Resolve the attempt. A timeout leaves it `unknown`, never `failed`.

Redirect safety: the Wallet approval URL carries only the session id. Wallet fetches the amount and merchant from Pay, and does not trust query params. The return URL is the session's own `returnHref`.

Needed from Wallet: an approval page at a stable path, and its client ID registered in `SERVICE_CLIENTS` with the `pay:service` scope (already supported).

Unlocks: the `wallet` method on `/checkout/[id]`.

## 3. Wallet funding API (Add money)

Wallet owns the UI. Pay owns bank-transfer account creation and the credit.

Endpoints (service-authenticated):

```
POST /api/service/funding/bank-transfer   Idempotency-Key, { sub, amountKobo }
  -> { transfer: { bankName, accountName, accountNumber, expiresAt }, fundingId }
GET  /api/service/funding/{fundingId}?sub={sub}
                                          -> { status: pending | credited | failed | unknown }
```

Notes:

- Funding uses a dynamic, amount-bound account. Providers declare the verified Accounts identity fields they need; static `createFundingAccount` remains unused.
- The `funding.received` handler matches Wallet requests before checkout transfers, credits the `wallet` product using the provider event id as its idempotency key, and sends unmatched, expired, repeated, or wrong-amount deposits to `suspense`.
- Funding status is scoped to the calling Wallet client and the `sub` supplied at creation; unknown or non-owned IDs return `unknown`.
- Card top-up stays off until the card form decision (section 9) is made.

**Recommendation:** bank transfer only for v1. Pay's Add money button links out to Wallet and never has its own page.

Unlocks: Add money, and retiring the `pay` wallet's funding path.

## 4. Send and request: recipient identifiers

Today recipients resolve by `@tag`. Both lookups are rate-limited, but a tag lookup confirms that an account exists.

Identifier
Pros
Cons

Exact `@tag`
Exists, unique, user-chosen
Enumerable if rate limits are weak

Verified phone or email
Familiar to users
Higher privacy risk. `contacts.ts` already stores only HMAC hashes

Accounts-issued payment ID
Not guessable
Users can't type it

**Recommendation:**

- **Exact-match `@tag` only.** No search and no prefix lookup, except within the sender's own recent recipients (already how `listRecentRecipients` works).
- **Phone and email resolution only for people who opted in** (`pay_users.discoverable`, default false, currently unused) and who have verified the contact. Return the same response for "not found" and "not discoverable".
- The lookup returns display name and tag only. Keep the existing per-user and per-IP limits (30 per minute and 90 per minute).
- Hub Send uses product `wallet`, not `pay`. A recipient with no `wallet` wallet cannot receive. Show a neutral message, and don't reveal why.

**Request lifecycle (new `payment_requests` table in Pay):**

```
requested -> paid | declined | cancelled | expired
```

- The requester creates a request for an exact tag and amount, with an optional note. Expiry: 7 days (confirm).
- Nothing is debited until the payer approves. Approval goes through the same PIN authorization as a transfer (section 2, option b).
- Paying creates a transfer with idempotency key `request:{id}`, so a double approval pays once.
- The state is server-owned. Requests are never shown as completed transfers.
- Notifications use the existing module: "Ada Okafor requested ₦3,000".

Unlocks: `send`, `request`. Send can ship before Request.

## 5. QR payments

Principle from the spec: a QR code identifies something. It never authorizes a payment.

**Recommendation:**

- The payload is **only an HTTPS URL** with an opaque, unguessable id. No names, amounts or account data.
- **Merchant QR:** the existing `/checkout/[id]` URL. This is the merchant QR format for the first batch. It carries no merchant name or amount; Pay resolves the session server-side and the checkout page shows the verified merchant and amount. A session is not reusable for unrelated sales because its binding and status are session-owned.
- **Person receive QR:** `/q/{token}`, a random 128-bit token the user can rotate. It resolves server-side to the user's tag and display name. It carries no amount, so the payer enters one and goes through normal Send authorization.
- **Scanner:** resolves the URL server-side, then shows the verified merchant or person and the exact amount before any authorization. Expired, malformed and already-paid requests each have their own message.
- **Web camera scanning:** the `BarcodeDetector` API is not available everywhere (Safari). Plan on a small JS decoder library, or a "paste or open link" fallback. Decide whether v1 needs in-browser scanning at all, because phone cameras already open URLs from QR codes.

Unlocks: `scan`. Merchant QR needs no new backend, so it can ship first.

## 6. Rewards

There is no rewards source yet, so there is nothing to build against.

**Recommendation:** defer, and keep the flag off. When a source exists, require:

- Read-only in v1: `GET /rewards/summary` and `GET /rewards`, per user.
- States: pending, available, redeemed, expired, reversed, each with an authoritative reference.
- No redeem button until the source confirms redemption and settlement. Rewards are never shown as spendable Wallet funds.

Decision needed from you: which service will own rewards, or is it out of v1?

## 7. Smaller items

Item
Status
Recommendation

External checkout customer identity
Code requires a Spurs Account (`requireUser`)
Keep it required for v1. Guest card checkout is a separate project

Result delivery to merchants
**Mostly built.** Signed, retried webhooks plus status polling exist
Mark resolved. Remaining work is documentation for merchants

Merchant onboarding and credentials
Admin create/approve/suspend, webhooks and onboarding checklist exist
Remaining: credential rotation and revocation flow, and merchant-facing docs

Service tokens for Wallet to Pay
**Built.** Accounts introspection, `pay:service` scope, client-to-product map
Mark resolved

Provider card form
Branding conflict unresolved
Keep `cardTokenization` off. Decide after the real provider is chosen

Bank-account linking
Not started
Defer. Bank transfer stays a payment option, not a saved account

Settlement, fees, refunds
Not defined
Needs business input. Checkout can run in sandbox without it, but not live

Real provider, fee schedule, limits, 60-minute expiry
Placeholders in `config/*`
Needs business input before launch

## 8. Legacy `product='pay'` data

`finishSignIn` still calls `ensureWallet(userId, 'pay')`. Before removing it:

1. Check whether any `pay`-product ledger account has a non-zero balance or entries.
2. If funds exist, migrate them to the `wallet` product with linked ledger entries, never edits.
3. Then stop creating `pay` wallets, hide the P2P routes, and drop the legacy handler.

Until step 1 is answered, leave it alone.

## 9. Suggested order

1. Decision 0 (ledger host). Everything depends on it.
2. Sections 1 and 2: balance and Wallet-paid checkout. These make the hub real.
3. Section 3: funding. Needs adapter work and the provider decision.
4. Section 5: merchant QR first, then person QR. Then section 4: Send, then Request.
5. Section 6: rewards, whenever a source exists.

## Decision log

| # | Decision | Chosen option | Owner | Date |
|---|---|---|---|---|
| 0 | Ledger host | Pay hosts the `wallet`-product ledger; Wallet owns the customer experience and product rules | | |
| 1 | Balance read | Pay performs a live, read-only local lookup of the `wallet`-product ledger | | |
| 2 | PIN handoff | Wallet collects the PIN and calls Pay's authenticated checkout service endpoint | | |
| 3 | Funding API | Bank transfer only for v1. `POST /api/service/funding/bank-transfer` (amount required) and `GET /api/service/funding/{fundingId}?sub=`. Dynamic per-request accounts; credits via `funding.received`; unmatched, wrong-amount, expired, unavailable-wallet and over-balance deposits go to suspense. | | |
| 4 | Recipient identifiers and request lifecycle | | | |
| 5 | QR format | Merchant checkout QR is `/checkout/{session-id}`. Person receive QR is `/q/{token}`. | | |
| 6 | Rewards source | | | |
| 7 | Items in the section 7 table | | | |
| 8 | Legacy `pay` data | Checked with `npm run check:legacy-pay`. Balances (if any) moved to the `wallet` product via the internal admin route. Pay wallets are no longer created at sign-in; `/api/transfers` and `sendMoney` removed. The `'pay'` product value stays until history is archived. | | |