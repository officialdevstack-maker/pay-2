import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { getBalance, systemAccountId } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { newReference } from '@/lib/ids';
import { db } from '@/server/db/client';
import { fundingRequests, payUsers } from '@/server/db/schema';
import type { ProviderEvent } from '@/server/providers';
import { handleWalletFunding } from './handler';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;
type Funding = Extract<ProviderEvent, { type: 'funding.received' }>;

integration('Wallet funding webhook handler', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function setup(amount: bigint) {
    const [user] = await db
      .insert(payUsers)
      .values({ accountsSub: `funding-handler-${randomUUID()}` })
      .returning();
    if (!user) throw new Error('Test user could not be created.');
    const wallet = await ensureWallet(user.id, 'wallet');
    const reference = newReference();
    const accountNumber = `98${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}`;
    const [request] = await db
      .insert(fundingRequests)
      .values({
        userId: user.id,
        clientId: 'wallet-funding-handler-test',
        product: 'wallet',
        amount,
        reference,
        idempotencyKey: randomUUID().replace(/-/g, ''),
        requestHash: 'a'.repeat(64),
        accountNumber,
        accountName: 'Spurs Wallet',
        bankName: 'Sample Bank',
        providerRef: 'provider-ref',
        status: 'pending',
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    if (!request) throw new Error('Funding request could not be created.');
    return { wallet, request };
  }

  const event = (request: typeof fundingRequests.$inferSelect, amount: bigint): Funding => ({
    type: 'funding.received',
    eventId: `evt_${randomUUID()}`,
    occurredAt: new Date(),
    accountNumber: request.accountNumber,
    reference: request.reference,
    amount,
    senderName: null,
  });
  const run = (input: Funding) => db.transaction((tx) => handleWalletFunding(input, tx));

  it('credits the wallet product and records the credited status', async () => {
    const { wallet, request } = await setup(12_500n);

    expect(await run(event(request, 12_500n))).toBe(true);
    expect(await getBalance(wallet.ledgerAccountId)).toBe(12_500n);
    const [saved] = await db.select().from(fundingRequests).where(eq(fundingRequests.id, request.id));
    expect(saved?.status).toBe('credited');
    expect(saved?.transactionId).toBeTruthy();
  });

  it('sends an amount mismatch to suspense and fails the request', async () => {
    const { wallet, request } = await setup(12_500n);
    const suspenseId = await systemAccountId('suspense');
    const before = await getBalance(suspenseId);

    expect(await run(event(request, 10_000n))).toBe(true);
    expect(await getBalance(wallet.ledgerAccountId)).toBe(0n);
    expect(await getBalance(suspenseId)).toBe(before + 10_000n);
    const [saved] = await db.select().from(fundingRequests).where(eq(fundingRequests.id, request.id));
    expect(saved?.status).toBe('failed');
  });

  it('sends conflicting account and reference identifiers to suspense', async () => {
    const { wallet, request } = await setup(12_500n);
    const suspenseId = await systemAccountId('suspense');
    const before = await getBalance(suspenseId);
    const conflicting: Funding = {
      ...event(request, 12_500n),
      accountNumber: '9899999999',
    };

    expect(await run(conflicting)).toBe(true);
    expect(await getBalance(wallet.ledgerAccountId)).toBe(0n);
    expect(await getBalance(suspenseId)).toBe(before + 12_500n);
  });

  it('does not credit a second deposit to an already credited request', async () => {
    const { wallet, request } = await setup(12_500n);
    const suspenseId = await systemAccountId('suspense');
    const before = await getBalance(suspenseId);

    expect(await run(event(request, 12_500n))).toBe(true);
    expect(await run(event(request, 12_500n))).toBe(true);
    expect(await getBalance(wallet.ledgerAccountId)).toBe(12_500n);
    expect(await getBalance(suspenseId)).toBe(before + 12_500n);
  });

  it('leaves unknown accounts for the fallback suspense handler', async () => {
    const unmatched: Funding = {
      type: 'funding.received',
      eventId: `evt_${randomUUID()}`,
      occurredAt: new Date(),
      accountNumber: '9899999999',
      reference: null,
      amount: 1_000n,
      senderName: null,
    };

    expect(await run(unmatched)).toBe(false);
  });
});
