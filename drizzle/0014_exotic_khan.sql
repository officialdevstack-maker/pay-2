-- Custom SQL migration file, put your code below! --
create or replace function payment_requests_guard() returns trigger as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'payment requests cannot be deleted';
  end if;
  if old.status = 'paid' then
    raise exception 'paid payment requests are immutable';
  end if;
  if new.requester_id <> old.requester_id
     or new.payer_id <> old.payer_id
     or new.amount <> old.amount
     or new.note is distinct from old.note
     or new.idempotency_key <> old.idempotency_key
     or new.request_hash <> old.request_hash
     or new.expires_at <> old.expires_at
     or new.created_at <> old.created_at then
    raise exception 'payment request terms are immutable';
  end if;
  return new;
end $$ language plpgsql;

create trigger payment_requests_guard_update
  before update on payment_requests
  for each row execute function payment_requests_guard();

create trigger payment_requests_guard_delete
  before delete on payment_requests
  for each row execute function payment_requests_guard();