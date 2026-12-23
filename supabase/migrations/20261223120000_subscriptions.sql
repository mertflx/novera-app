-- Abonelikler: dönemlik ödemeler. renews_on bilinen bir ödeme günüdür; sıradaki tarih uygulamada hesaplanır, satır her ay güncellenmez.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  url text check (char_length(url) <= 2000 and url ~* '^https?://[^[:space:]]+$'),
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  cycle text not null default 'monthly' check (cycle in ('weekly', 'monthly', 'quarterly', 'semiannual', 'yearly')),
  renews_on date not null check (renews_on between '2000-01-01' and '2100-12-31'),
  active boolean not null default true,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);

alter table public.subscriptions enable row level security;
drop policy if exists "owner" on public.subscriptions;
create policy "owner" on public.subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.subscriptions from anon;
grant select, insert, update, delete on public.subscriptions to authenticated;

alter publication supabase_realtime add table public.subscriptions;

-- MCP uçları 20261222150000_links_gifts.sql içindekilerle aynıdır; yalnızca subscriptions eklendi.
create or replace function public.api_shelf_read(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['mcp']);
begin
  return jsonb_build_object(
    'links', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id' order by l.pinned desc, l.created_at desc)
      from public.project_links l where l.user_id = uid), '[]'),
    'gifts', coalesce((select jsonb_agg(to_jsonb(g) - 'user_id' order by g.created_at desc)
      from public.gift_ideas g where g.user_id = uid), '[]'),
    'subscriptions', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' order by s.created_at)
      from public.subscriptions s where s.user_id = uid), '[]'),
    'timezone', coalesce((select t.timezone from public.settings t where t.user_id = uid), 'Europe/Istanbul')
  );
end $$;

/* Sözleşme api_manage_write ile aynıdır: yalnızca p_values içindeki alanlar değişir, dönüş {row, previous}. */
create or replace function public.api_shelf_write(p_token text, p_table text, p_op text, p_id uuid default null, p_values jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.api_user(p_token, array['mcp']);
  v jsonb := coalesce(p_values, '{}');
  allowed text[];
  prev jsonb;
  res jsonb;
  l public.project_links;
  g public.gift_ideas;
  s public.subscriptions;
begin
  allowed := case p_table
    when 'project_links' then array['title', 'url', 'note', 'pinned']
    when 'gift_ideas' then array['title', 'url', 'note', 'price', 'currency']
    when 'subscriptions' then array['name', 'url', 'amount', 'currency', 'cycle', 'renews_on', 'active', 'note']
  end;
  if allowed is null or p_op is null or p_op not in ('insert', 'update', 'delete') then
    raise exception 'Geçersiz işlem.' using errcode = '22023';
  end if;
  if jsonb_typeof(v) <> 'object' or exists (select 1 from jsonb_object_keys(v) k where k <> all(allowed)) then
    raise exception 'Bilinmeyen alan.' using errcode = '22023';
  end if;
  if (p_op = 'insert') <> (p_id is null) then
    raise exception 'Kimlik yalnızca güncelleme ve silmede verilir.' using errcode = '22023';
  end if;

  if p_op <> 'insert' then
    if p_table = 'project_links' then
      select to_jsonb(r) into prev from public.project_links r where r.id = p_id and r.user_id = uid for update;
    elsif p_table = 'subscriptions' then
      select to_jsonb(r) into prev from public.subscriptions r where r.id = p_id and r.user_id = uid for update;
    else
      select to_jsonb(r) into prev from public.gift_ideas r where r.id = p_id and r.user_id = uid for update;
    end if;
    if prev is null then raise exception 'Kayıt bulunamadı.' using errcode = 'P0002'; end if;
  end if;

  if p_op = 'delete' then
    if p_table = 'project_links' then
      delete from public.project_links r where r.id = p_id and r.user_id = uid;
    elsif p_table = 'subscriptions' then
      delete from public.subscriptions r where r.id = p_id and r.user_id = uid;
    else
      delete from public.gift_ideas r where r.id = p_id and r.user_id = uid;
    end if;
    return jsonb_build_object('row', null, 'previous', prev - 'user_id');
  end if;

  if p_table = 'project_links' then
    l := jsonb_populate_record(null::public.project_links, coalesce(prev, '{}') || v);
    if p_op = 'insert' then
      insert into public.project_links as r (user_id, title, url, note, pinned)
      values (uid, l.title, l.url, coalesce(l.note, ''), coalesce(l.pinned, false))
      returning to_jsonb(r) into res;
    else
      update public.project_links r set title = l.title, url = l.url, note = l.note, pinned = l.pinned
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;
  elsif p_table = 'subscriptions' then
    s := jsonb_populate_record(null::public.subscriptions, coalesce(prev, '{}') || v);
    if p_op = 'insert' then
      insert into public.subscriptions as r (user_id, name, url, amount, currency, cycle, renews_on, active, note)
      values (uid, s.name, s.url, s.amount, coalesce(s.currency, 'TRY'), coalesce(s.cycle, 'monthly'), s.renews_on, coalesce(s.active, true), coalesce(s.note, ''))
      returning to_jsonb(r) into res;
    else
      update public.subscriptions r set name = s.name, url = s.url, amount = s.amount, currency = s.currency,
        cycle = s.cycle, renews_on = s.renews_on, active = s.active, note = s.note
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;
  else
    g := jsonb_populate_record(null::public.gift_ideas, coalesce(prev, '{}') || v);
    -- Link değiştiyse eski fiyat artık o ürüne ait değildir
    if v ? 'price' then
      g.price_checked_at := case when g.price is not null then now() end;
    elsif g.url is distinct from (prev ->> 'url') then
      g.price := null;
      g.price_checked_at := null;
    end if;
    if p_op = 'insert' then
      insert into public.gift_ideas as r (user_id, title, url, note, price, currency, price_checked_at)
      values (uid, g.title, g.url, coalesce(g.note, ''), g.price, coalesce(g.currency, 'TRY'), g.price_checked_at)
      returning to_jsonb(r) into res;
    else
      update public.gift_ideas r set title = g.title, url = g.url, note = g.note, price = g.price,
        currency = g.currency, price_checked_at = g.price_checked_at
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;
  end if;
  return jsonb_build_object('row', res - 'user_id', 'previous', prev - 'user_id');
end $$;
