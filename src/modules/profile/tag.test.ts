import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { getTag, setTag } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('setting a Spurs tag', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function user() {
    const [row] = await db
      .insert(payUsers)
      .values({ accountsSub: `tag-${randomUUID()}` })
      .returning({ id: payUsers.id });
    if (!row) throw new Error('User fixture failed.');
    return row.id;
  }
  const fresh = () => `t${randomBytes(6).toString('hex')}`;

  it('stores the normalised tag and refuses a second change', async () => {
    const id = await user();
    const tag = fresh();
    expect(await getTag(id)).toBeNull();
    expect(await setTag(id, `@${tag.toUpperCase()}`)).toBe(tag);
    expect(await getTag(id)).toBe(tag);
    await expect(setTag(id, fresh())).rejects.toMatchObject({ code: 'TAG_ALREADY_SET' });
    expect(await getTag(id)).toBe(tag);
  });

  it('refuses a tag someone else holds, whatever the case', async () => {
    const tag = fresh();
    await setTag(await user(), tag);
    await expect(setTag(await user(), tag.toUpperCase())).rejects.toMatchObject({ code: 'TAG_TAKEN' });
  });

  it('refuses invalid and reserved tags', async () => {
    const id = await user();
    for (const bad of ['ab', 'admin', 'spurs_help', 'a__b', '9abc']) {
      await expect(setTag(id, bad)).rejects.toMatchObject({ code: 'INVALID_TAG' });
    }
    expect(await getTag(id)).toBeNull();
  });
});
