create table transfer_intents (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references pay_users(id),
  recipient_id uuid not null references pay_users(id),
  amount bigint not null check (amount > 0),
  note text,
  idempotency_key text not null,
  request_hash text not null,
  status text not null default 'open' check (status in ('open', 'completed', 'cancelled')),
  expires_at timestamptz not null,
  transfer_reference text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (sender_id <> recipient_id),
  check (status <> 'completed' or (transfer_reference is not null and completed_at is not null))
);

create unique index transfer_intents_sender_key_uq on transfer_intents (sender_id, idempotency_key);
create index transfer_intents_sender_created_idx on transfer_intents (sender_id, created_at);

create function transfer_intents_guard() returns trigger language plpgsql as $$
begin
  if old.status = 'completed' then
    raise exception 'completed transfer intents are immutable';
  end if;
  if new.id <> old.id or new.sender_id <> old.sender_id or new.recipient_id <> old.recipient_id
     or new.amount <> old.amount or new.note is distinct from old.note
     or new.idempotency_key <> old.idempotency_key or new.request_hash <> old.request_hash
     or new.expires_at <> old.expires_at or new.created_at <> old.created_at then
    raise exception 'transfer intent details are immutable';
  end if;
  if new.status <> old.status and not (
       (old.status = 'open' and new.status in ('completed', 'cancelled'))
    or (old.status = 'cancelled' and new.status = 'completed')
  ) then
    raise exception 'invalid transfer intent status change from % to %', old.status, new.status;
  end if;
  return new;
end $$;

create trigger transfer_intents_guard before update on transfer_intents
  for each row execute function transfer_intents_guard();

create function transfer_intents_no_delete() returns trigger language plpgsql as $$
begin
  raise exception 'transfer intents cannot be deleted';
end $$;

create trigger transfer_intents_no_delete before delete on transfer_intents
  for each row execute function transfer_intents_no_delete();