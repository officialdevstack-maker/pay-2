import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requiredIdentity: [] as string[],
  identity: { bvn: null as string | null, name: null as string | null, phoneNumber: null as string | null },
  createCheckoutAccount: vi.fn(async () => ({
    accountNumber: '1234567890',
    accountName: 'Spurs Wallet',
    bankName: 'Sample Bank',
    providerRef: 'provider-ref',
  })),
  select: vi.fn(),
  selectFrom: vi.fn(),
  selectWhere: vi.fn(),
  selectLimit: vi.fn(async () => [{ accountsSub: '42' }]),
}));

vi.mock('./index', () => ({
  getProvider: async () => ({
    requiredIdentity: mocks.requiredIdentity,
    createCheckoutAccount: mocks.createCheckoutAccount,
  }),
}));
vi.mock('@/server/accounts/identity', () => ({
  getVerifiedAccountDetails: async () => mocks.identity,
}));
vi.mock('@/server/db/client', () => ({
  db: { select: mocks.select },
}));

import { createPaymentAccount } from './payment-account';

const input = {
  userId: 'user-id',
  reference: 'SPY_1234567890ABCDEFG',
  amount: 100n,
  name: 'Spurs Wallet',
  expiresAt: new Date(),
};

describe('createPaymentAccount', () => {
  beforeEach(() => {
    mocks.requiredIdentity = [];
    mocks.identity = { bvn: null, name: null, phoneNumber: null };
    mocks.createCheckoutAccount.mockClear();
    mocks.select.mockClear();
    mocks.selectFrom.mockClear();
    mocks.selectWhere.mockClear();
    mocks.selectLimit.mockClear();
    mocks.select.mockImplementation(() => ({ from: mocks.selectFrom }));
    mocks.selectFrom.mockImplementation(() => ({ where: mocks.selectWhere }));
    mocks.selectWhere.mockImplementation(() => ({ limit: mocks.selectLimit }));
    mocks.selectLimit.mockResolvedValue([{ accountsSub: '42' }]);
  });

  it('skips identity lookup when the provider needs no identity fields', async () => {
    await createPaymentAccount(input);

    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.createCheckoutAccount).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ bvn: expect.anything() }),
    );
  });

  it('describes all missing identity fields without naming a provider', async () => {
    mocks.requiredIdentity = ['bvn', 'name'];
    mocks.identity = { bvn: null, name: null, phoneNumber: '+2348012345678' };

    await expect(createPaymentAccount(input)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: expect.stringContaining('BVN and name'),
    });
  });

  it('passes only the identity fields required by the provider', async () => {
    mocks.requiredIdentity = ['name', 'phone'];
    mocks.identity = { bvn: '12345678901', name: 'Test User', phoneNumber: '+2348012345678' };

    await createPaymentAccount(input);

    expect(mocks.createCheckoutAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({ customerName: 'Test User', phoneNumber: '+2348012345678' }),
    );
    expect(mocks.createCheckoutAccount).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ bvn: expect.anything() }),
    );
  });
});
