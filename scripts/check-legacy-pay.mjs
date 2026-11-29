#!/usr/bin/env node
import nextEnv from '@next/env';
import pg from 'pg';

nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is empty. Check .env.local.');
  process.exit(1);
}
console.log('Checking:', new URL(url).host);

const pool = new pg.Pool({ connectionString: url, max: 1 });

try {
  const { rows } = await pool.query(`
    select
      count(*)::int                                          as wallets,
      count(*) filter (where a.balance <> 0)::int            as with_balance,
      count(*) filter (where w.status <> 'active')::int      as not_active,
      coalesce(sum(a.balance), 0)::text                      as total_kobo,
      (select count(*)::int from ledger_entries e
         where e.account_id in (select ledger_account_id from wallets where product = 'pay')) as entries,
      (select max(e.created_at) from ledger_entries e
         where e.account_id in (select ledger_account_id from wallets where product = 'pay')) as last_entry,
      (select count(*)::int from wallet_pins where product = 'pay') as pins
    from wallets w
    join ledger_accounts a on a.id = w.ledger_account_id
    where w.product = 'pay'
  `);
  const r = rows[0];
  console.log(r);

  if (r.with_balance > 0) {
    console.error(`\n${r.with_balance} legacy pay wallet(s) hold ${r.total_kobo} kobo. Migrate them before removing anything.`);
    process.exitCode = 1;
  } else {
    console.log('\nNo legacy pay balances. Safe to stop creating pay wallets and retire the P2P path.');
    if (r.entries > 0) console.log(`History exists (${r.entries} entries, last ${r.last_entry}). Keep those rows; do not delete them.`);
  }
} catch (error) {
  console.error('Check failed:', error.code ?? '', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
