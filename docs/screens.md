<!-- docs/screens.md -->
# Screens

Wireframes, content and states for each route. Components are named as in [design-system.md](design-system.md). Copy follows [content-guidelines.md](content-guidelines.md). Rules and error handling come from [product-spec.md](product-spec.md).

Wireframes are structure, not pixels. Sample payment data uses real-looking NGN amounts and merchant names; never display provider sample data as if it were live.

Every screen handles loading, empty, error, offline, pending, blocked and success where they apply (product-spec section 9).

## Shell

```
Mobile                                  Desktop (768+)
┌──────────────────────────┐            ┌────────┬─────────────────────┐
│ Spurs Pay                │            │ Spurs  │                     │
├──────────────────────────┤            │ Pay    │   content (560)     │
│                          │            │        │                     │
│ content                  │            │ Home   │                     │
│                          │            │ Activity                     │
│                          │            │ Rewards                      │
├──────────────────────────┤            │ Methods                      │
│Home Activity Rewards Settings│         │ Settings                     │
└──────────────────────────┘            └────────┴─────────────────────┘
```

Rules: navigation contains only built routes. Send, Request, Scan, and Add money are home actions, not permanent tabs. Payment methods remain reachable from Home and Settings. The "Verify your email" banner sits below the mobile header while email verification is required. Checkout is opened by an authorized Spurs product, approved merchant, or verified QR, not from the navigation.

## 1. Home `/`

```
┌──────────────────────────┐
│ Finish setting up        │  ← only for real, actionable requirements
│ Verify your email        │
├──────────────────────────┤
│ Spurs Wallet             │
│ ₦24,500.00       Hide    │  ← authoritative Wallet response only
│ [Add money]              │
├──────────────────────────┤
│ [Send] [Request] [Scan QR]│  ← clear, labeled quick actions
├──────────────────────────┤
│ Payment methods   Manage │
│ Visa •••• 5438           │
│ Bank account             │
├──────────────────────────┤
│ Rewards                  │
│ Available rewards   View │  ← only when the rewards service has data
├──────────────────────────┤
│ Recent activity  See all │
│ ┌──────────────────────┐ │
│ │ Ada Okafor    −₦850  │ │
│ │ Sent · 2:14 PM       │ │
│ └──────────────────────┘ │
└──────────────────────────┘
```

Content:

- The balance and its availability come from the authenticated Wallet API. Pay never stores a duplicate balance.
- Send, Request, Scan, and Add money open only when their Wallet/transfer/QR contracts are live. Add money is a Wallet-owned funding flow.
- Payment methods and rewards summaries come from their owning services, not mock state.
- Setup shows only real, actionable requirements. Wallet PIN entry and verification remain in Wallet's secure authorization flow.
- Recent activity shows supported, reconciled actions from their owning services. `See all` opens Activity.

States:

| State | Treatment |
| --- | --- |
| Loading | Wallet balance, action, and activity skeletons |
| Wallet unavailable | Explain that the balance cannot be loaded; do not show a stale or fabricated amount |
| No activity | "No activity yet." with the relevant available action |
| No rewards | Hide the rewards summary or show the service's real empty state |
| Offline | Offline shows a static page. Authenticated pages are never cached. Do not imply a payment succeeded |
| Account blocked | Explain the restriction and the action needed before any affected money action |

Dependencies: profile/verification state, Wallet, transfer, QR, payment-method, rewards, and activity services.

## 2. Payment methods `/payment-methods`

```
┌──────────────────────────┐
│ Payment methods          │
│                          │
│ Spurs Wallet             │
│ Balance via Wallet       │
├──────────────────────────┤
│ Cards                    │
│ Visa •••• 5438            │
│                          │
│ Bank accounts            │
│ Verified accounts only   │
│                          │
│ [ Add payment method ]   │
└──────────────────────────┘
```

- Show Spurs Wallet as the balance owner and payment source; any displayed balance comes directly from Wallet.
- Cards display only card network, last four digits, and a safe expiry summary where needed. Never display or store PAN/CVV.
- Bank accounts are listed only after secure ownership verification. Bank transfer remains a payment option, not proof that an account is linked.
- Add/remove card or bank-account actions use approved tokenization/verification, clear confirmation, and provider-neutral errors. Provider form branding is blocked on the open decision in product-spec section 13.
- If Wallet is unavailable, state that plainly and offer another eligible method. Do not claim the Wallet is connected based on a client flag.

## 3. Hosted checkout `/checkout/[id]`

```
┌──────────────────────────┐
│ Merchant name            │
│ Payment                  │
│                          │
│ Amount                   │
│ ₦12,500.00               │
│ Reference SPY_8K2M…      │
│                          │
│ Choose a payment method  │
│ ○ Spurs Wallet           │
│ ○ Visa •••• 5438         │
│ ○ Bank transfer          │
│                          │
│ [ Pay ₦12,500.00 ]       │
└──────────────────────────┘
```

- Merchant identity, amount, and currency are server-owned and read-only. Checkout accepts sessions only from authorized Spurs products or approved external merchants.
- Show the merchant's verified display name. Return links must resolve only to a URL configured for that merchant; never trust an arbitrary browser-supplied redirect.
- List only methods eligible for this session. Wallet available funds may be shown only from Wallet's authoritative response.
- Wallet: invoke the agreed Wallet authorization/debit contract. PIN ownership and entry are unresolved; do not implement a Pay-owned PIN.
- Card: collect credentials only through approved tokenized/embedded fields. Do not submit raw card data to Pay.
- Bank transfer: show the session's account details and an explicit pending state. Confirm only after a verified provider event.
- Prevent duplicate submit. Retries reuse the same idempotency key and check the same attempt.

States:

| State | Treatment |
| --- | --- |
| Loading | Checkout summary and method skeletons |
| Expired or invalid session | Explain that checkout is unavailable and provide a safe return to the requesting merchant |
| Wallet unavailable/insufficient | Do not debit; offer another eligible method |
| Card authentication/decline | Provider-neutral explanation; offer safe retry or another method |
| Bank transfer pending | Keep instructions and explain that confirmation is pending |
| Unknown outcome | "We couldn't confirm this payment yet." Check the existing attempt; never start a second payment |
| Success | Show a confirmed receipt summary and return to the requesting merchant |
| Failure | Show the mapped reason and retain a safe route back to the merchant |

## 4. Activity `/activity`

```
┌──────────────────────────┐
│ Activity                 │
│                          │
│ Today                    │
│ Merchant        −₦850   │
│ Paid · 2:14 PM           │
│                          │
│ Yesterday                │
│ Merchant       −₦12,500 │
│ Paid · 6:20 PM           │
└──────────────────────────┘
```

- List supported payments, transfers, and requests newest first. Wallet funding stays in Wallet activity and rewards remain in their owning service until reconciled.
- Checkout rows show merchant names and paid amounts. Transfer rows show the counterparty and use "Sent" or "Received". Request rows use "Needs your reply" or "Waiting for reply"; paid requests use "Paid".
- Selecting a checkout, transfer, or paid request row opens `/activity/[reference]`. Waiting, declined, cancelled, and expired requests open `/request/{id}`.
- Rows show counterparty or merchant, amount, status, and time in Africa/Lagos. `Paid` means money moved; `Processing` means pending checkout activity or a request still waiting.
- Data and status come from the owning service. Do not imply that different services share one ledger or settlement state.
- Pagination and filters follow the activity API contract; never display provider references.

## 5. Payment detail `/activity/[reference]`

```
┌──────────────────────────┐
│ ‹ Activity               │
│ Activity                 │
│                          │
│ Paid                     │
│ −₦12,500.00              │
│ Merchant name            │
│                          │
│ Method   Visa •••• 5438  │
│ Date     16 Nov 2026     │
│ Time     2:14 PM         │
│ Ref      SPY_8K2M…  Copy │
└──────────────────────────┘
```

- Show the owning service, server-confirmed status, amount, safe payment-method summary, date/time in Africa/Lagos, and authoritative reference.
- Transfer and paid-request receipts show the other person as "From" or "To"; checkout receipts show the merchant.
- Pending payments remain visibly pending. Reversals link to the original payment where possible.
- Unknown references return not found. Never expose a provider reference or raw provider message.

## Money actions

Send, Request, Scan, and Add money start from clearly labeled Home actions. Their flow screens must:

- resolve recipients and QR requests from trusted services before displaying identity or amount
- show the recipient/merchant and exact amount before authorization
- use Wallet's secure authorization handoff; never collect a Wallet PIN in Pay
- distinguish requests from completed transfers and show pending states honestly
- prevent duplicate actions with service-supported idempotency
- remain hidden until the route and service contract are live

NFC tap-to-pay is a later native-app phase and is not represented as a working web action.

### Send `/send` and `/send/[id]`

- Pay creates a transfer intent with an exact recipient tag, amount and optional note, then redirects to the review screen.
- The Send form shows `Available in Wallet` when balance display is enabled and warns while typing if the amount exceeds it.
- The review screen shows server-owned recipient and amount details. Pay never collects or stores a Wallet PIN.
- If the live balance is insufficient on review, Pay hides `Continue to Spurs Wallet` and shows an insufficient-funds warning with optional Add money link.
- Continue to Spurs Wallet opens the configured Wallet approval page with `intent=<id>`.
- Wallet reads the intent summary from Pay and performs the PIN-protected approval. Pay confirms the final status on `/send/[id]`.
- An intent is idempotent and may end only open, completed or cancelled. Expiration is a derived status.

## 6. Scan QR `/scan`

```
┌──────────────────────────┐
│ ‹ Home                   │
│ Scan QR                  │
│                          │
│ [ Scan with camera ]     │
│                          │
│ Payment link             │
│ [____________________]   │
│ [ Open payment ]         │
└──────────────────────────┘
```

- The route appears only while the `scan` feature flag is enabled.
- Camera scanning uses `BarcodeDetector` when available. Browsers without it show the paste-link fallback.
- The server accepts only an HTTPS or matching local-origin URL for `/checkout/{uuid}` or `/q/{22-character-token}`. Query parameters, fragments and credentials do not affect resolution.
- A resolved checkout opens `/checkout/[id]`; a person code opens `/q/[token]`. Neither starts or approves a payment.
- The checkout page owns the verified merchant, amount, expiry and confirmation state.
- A static or printed QR pointing at one checkout session binds to the first customer who opens it. Merchants need a fresh session per sale.

## Rewards

Show a rewards summary and history only when backed by the rewards service. Label pending, available, redeemed, expired, and reversed states accurately. Do not promise redemption or treat rewards as spendable Wallet funds unless the service confirms it.

## 7. Settings `/settings`

```
┌──────────────────────────┐
│ Settings                 │
│ Name from Accounts       │
│ email@example.com        │
│ Spurs tag                │
│ Payment methods          │
│ Manage in Spurs Accounts │
│ Appearance               │
│ [ Sign out ]             │
└──────────────────────────┘
```

- Name and email are read-only and managed in Spurs Accounts.
- The Spurs tag row links to `/settings/tag`. Unset users enter a tag and confirm it in a two-step flow; set tags are read-only because tags are permanent.
- Appearance offers System, Light, and Dark.
- Sign out is a form POST to `/auth/logout`.
- Wallet PIN setup, change, and recovery belong to Wallet. Do not add a Pay PIN setting.

## 7. Signed out `/signed-out`

Minimal, outside the shell. Wordmark, one heading, one sentence, one link.

- Signed out: "You're signed out" and "Sign in again".
- Sign-in failed (`?error=signin`): "We could not sign you in", "The sign-in was cancelled or expired. Try again." and "Sign in again".

## 8. Blocked states

Full-screen state for suspended accounts or a required verification step that prevents checkout. Explain the issue and provide the relevant Accounts/support action. Do not show active payment actions while blocked.

## 9. Offline and network failure

- No connection: show "You appear to be offline." The offline shell is static and authenticated pages are never cached. Do not claim a payment failed or succeeded.
- Timeout: show "We couldn't confirm this payment yet." Retry/status checks must use the same session and idempotency key. Never create a duplicate payment just because the response was lost.
