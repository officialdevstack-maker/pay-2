import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { getReceiveCode, resolveReceiveCode, rotateReceiveCode } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('receive codes', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function person(withTag = true) {
    const tag = `t${randomBytes(6).toString('hex')}`;
    const [user] = await db
      .insert(payUsers)
      .values({ accountsSub: `rc-${randomUUID()}`, tag: withTag ? tag : null, displayName: `Person ${tag}` })
      .returning({ id: payUsers.id });
    if (!user) throw new Error('User fixture failed.');
    return { id: user.id, tag };
  }

  it('creates one stable code and resolves it to name and tag only', async () => {
    const owner = await person();
    const viewer = await person();
    const first = await getReceiveCode(owner.id);
    const second = await getReceiveCode(owner.id);
    expect(first?.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(second?.token).toBe(first?.token);

    const resolved = await resolveReceiveCode(viewer.id, first!.token);
    expect(resolved).toEqual({ name: `Person ${owner.tag}`, tag: owner.tag, isSelf: false });
    expect((await resolveReceiveCode(owner.id, first!.token))?.isSelf).toBe(true);
  });

  it('stops resolving the old token after a rotation', async () => {
    const owner = await person();
    const viewer = await person();
    const before = await getReceiveCode(owner.id);
    await rotateReceiveCode(owner.id);
    const after = await getReceiveCode(owner.id);

    expect(after?.token).not.toBe(before?.token);
    expect(await resolveReceiveCode(viewer.id, before!.token)).toBeNull();
    expect((await resolveReceiveCode(viewer.id, after!.token))?.tag).toBe(owner.tag);
  });

  it('returns null for malformed or unknown tokens', async () => {
    const viewer = await person();
    expect(await resolveReceiveCode(viewer.id, 'short')).toBeNull();
    expect(await resolveReceiveCode(viewer.id, randomBytes(16).toString('base64url'))).toBeNull();
  });

  it('gives no code to a user without a tag', async () => {
    const untagged = await person(false);
    expect(await getReceiveCode(untagged.id)).toBeNull();
    await expect(rotateReceiveCode(untagged.id)).rejects.toMatchObject({ code: 'TAG_REQUIRED' });
  });
});
