alter table public.holdings
  alter column quantity drop not null,
  add column if not exists snapshot_value numeric check (snapshot_value > 0);

alter table public.holdings add constraint holdings_quantity_or_fund_value
  check (quantity is not null or (symbol ~ '^FON\.[A-Z0-9]{3}$' and snapshot_value is not null));

alter table public.settings add column if not exists notify_portfolio_close boolean not null default true;

create function public.portfolio_close_candidates(market text, session_date date)
returns table (user_id uuid, symbol text, quantity numeric)
language sql stable security definer set search_path = '' as $$
  select h.user_id, h.symbol, h.quantity
  from public.holdings h
  join public.settings s on s.user_id = h.user_id
  where s.notify_portfolio_close
    and h.quantity is not null
    and case market
      when 'bist' then h.symbol like '%.IS'
      when 'us' then h.symbol ~ '^[A-Z][A-Z0-9-]{0,9}$'
      else false end
    and exists (select 1 from public.push_subscriptions p where p.user_id = h.user_id)
    and not exists (
      select 1 from public.notification_log l
      where l.kind = 'close_' || market and l.ref_id = h.user_id and l.slot = session_date::text
    )
  order by h.user_id, h.id;
$$;

create function public.claim_portfolio_close(market text, session_date date, recipients uuid[])
returns setof uuid
language sql security definer set search_path = '' as $$
  insert into public.notification_log (user_id, kind, ref_id, slot)
  select s.user_id, 'close_' || market, s.user_id, session_date::text
  from public.settings s
  where s.user_id = any(recipients) and s.notify_portfolio_close and market in ('bist', 'us')
  on conflict (kind, ref_id, slot) do nothing
  returning user_id;
$$;

revoke execute on function public.portfolio_close_candidates(text, date) from public, anon, authenticated;
revoke execute on function public.claim_portfolio_close(text, date, uuid[]) from public, anon, authenticated;
grant execute on function public.portfolio_close_candidates(text, date) to service_role;
grant execute on function public.claim_portfolio_close(text, date, uuid[]) to service_role;
