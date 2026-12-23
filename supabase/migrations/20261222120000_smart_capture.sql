-- Akıllı kayıt: etkinlikler, tekrarlama, proje anahtar kelimeleri, erişim anahtarları ve tek kayıt hattı.

-- ---------------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  description text not null default '' check (char_length(description) <= 5000),
  location text not null default '' check (char_length(location) <= 200),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  remind_at timestamptz,
  recurrence text check (recurrence ~ '^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,]+)*$' and char_length(recurrence) <= 120),
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);
create index on public.events (user_id, starts_at);
create index on public.events (project_id);
create index events_remind_at_idx on public.events (remind_at) where remind_at is not null;

alter table public.events enable row level security;
alter table public.events force row level security;
revoke all on public.events from anon, authenticated;
grant select, insert, update, delete on public.events to authenticated;
create policy "owner" on public.events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter publication supabase_realtime add table public.events;

alter table public.tasks
  add column location text not null default '' check (char_length(location) <= 200),
  add column tags text[] not null default '{}' check (cardinality(tags) <= 20),
  add column recurrence text check (recurrence ~ '^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,]+)*$' and char_length(recurrence) <= 120),
  -- Tekrarlayan görev tamamlanınca doğan bir sonraki görev, kaynağını burada tutar
  add column recurs_from uuid references public.tasks on delete set null;
create index on public.tasks (recurs_from) where recurs_from is not null;

alter table public.notes add column tags text[] not null default '{}' check (cardinality(tags) <= 20);

alter table public.projects add column keywords text[] not null default '{}' check (cardinality(keywords) <= 60);

alter table public.settings
  add column event_minutes int not null default 60 check (event_minutes between 5 and 1440),
  add column event_remind_minutes int not null default 30 check (event_remind_minutes between -1 and 10080), -- -1 = hatırlatma yok
  add column task_remind_minutes int not null default 0 check (task_remind_minutes between -1 and 10080),
  add column ai_capture boolean not null default true;

-- Örnek projeler ve anahtar kelimeleri (proje penceresinden değiştirilebilir)
insert into public.projects (user_id, name, color, sort_order, keywords)
select u.id, v.name, v.color, 100 + v.ord, v.keywords
from auth.users u cross join (values
  ('Üniversite', '#60A5FA', 1, array['ders','sınav','vize','final','ödev','çalış','istatistik','quiz','hoca','laboratuvar']),
  ('Alışveriş', '#34D399', 2, array['ekmek','süt','market','alışveriş','yumurta','peynir','su al','meyve','sebze','deterjan','kahve al','şampuan'])
) as v(name, color, ord, keywords)
where not exists (select 1 from public.projects p where p.user_id = u.id and lower(p.name) = lower(v.name));

-- ---------------------------------------------------------------------------
-- Erişim anahtarları: yalnızca SHA-256 özeti saklanır, düz hâli bir kez gösterilir.
-- ---------------------------------------------------------------------------
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('shortcut', 'mcp', 'feed', 'calendar')),
  label text not null default '' check (char_length(label) <= 60),
  token_hash text not null unique,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.api_tokens (user_id);
alter table public.api_tokens enable row level security;
alter table public.api_tokens force row level security;
revoke all on public.api_tokens from anon, authenticated;
grant select (id, user_id, kind, label, last_used_at, created_at), delete on public.api_tokens to authenticated;
create policy "owner read" on public.api_tokens for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner delete" on public.api_tokens for delete to authenticated using ((select auth.uid()) = user_id);

-- Kayıt günlüğü: aynı anahtarla gelen kayıt ikinci kez işlenmez; geri alma bilgisi burada durur.
create table public.captures (
  user_id uuid not null references auth.users on delete cascade,
  key uuid not null,
  text text not null,
  source text not null default 'app',
  result jsonb not null,
  undo jsonb not null default '[]',
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.captures enable row level security; -- politika yok: yalnızca aşağıdaki işlevler erişir
revoke all on public.captures from anon, authenticated;

create or replace function public.create_api_token(p_kind text, p_label text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  raw text := 'nvr_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  if uid is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  if (select count(*) from public.api_tokens where user_id = uid) >= 20 then
    raise exception 'too many tokens' using errcode = 'P0001';
  end if;
  insert into public.api_tokens (user_id, kind, label, token_hash)
  values (uid, p_kind, left(coalesce(p_label, ''), 60), encode(sha256(convert_to(raw, 'UTF8')), 'hex'));
  return raw;
end $$;

-- Çağıranı çözer: oturum varsa oturum sahibi, yoksa yetkisi uygun anahtarın sahibi.
create or replace function private.api_user(p_token text, p_kinds text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  tid uuid;
  seen timestamptz;
begin
  if p_token is null then
    uid := (select auth.uid());
  else
    select t.user_id, t.id, t.last_used_at into uid, tid, seen from public.api_tokens t
    where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and t.kind = any(p_kinds);
    if tid is not null and (seen is null or seen < now() - interval '1 minute') then
      update public.api_tokens set last_used_at = now() where id = tid;
    end if;
  end if;
  if uid is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  return uid;
end $$;

-- ---------------------------------------------------------------------------
-- Kayıt hattı
-- ---------------------------------------------------------------------------
/* Çözümleme için gereken en küçük bağlam: ayarlar, projeler, eşleştirilecek açık kayıtlar. */
create or replace function public.api_context(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['shortcut', 'mcp']);
begin
  return jsonb_build_object(
    'settings', (select jsonb_build_object('timezone', s.timezone, 'event_minutes', s.event_minutes,
        'event_remind_minutes', s.event_remind_minutes, 'task_remind_minutes', s.task_remind_minutes, 'ai_capture', s.ai_capture)
      from public.settings s where s.user_id = uid),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'keywords', p.keywords) order by p.sort_order)
      from public.projects p where p.user_id = uid), '[]'),
    'tasks', coalesce((select jsonb_agg(x) from (
      select t.id, t.title, t.due_at, t.remind_at from public.tasks t
      where t.user_id = uid and t.status <> 'done' order by t.due_at nulls last, t.created_at desc limit 300) x), '[]'),
    'events', coalesce((select jsonb_agg(x) from (
      select e.id, e.title, e.starts_at, e.ends_at, e.remind_at from public.events e
      where e.user_id = uid and e.ends_at > now() - interval '2 hours' order by e.starts_at limit 200) x), '[]')
  );
end $$;

/*
 * Bir kaydı tek işlemde uygular. p_ops öğeleri:
 *   {op:'insert', table:'tasks'|'events'|'notes', id, values:{...}}
 *   {op:'update', table:'tasks'|'events', id, values:{due_at, remind_at, status | starts_at, ends_at, remind_at}}
 * Aynı p_key ikinci kez gelirse ilk sonuç döner. p_key yoksa son 30 saniyedeki aynı metin mükerrer sayılır.
 */
create or replace function public.api_capture(p_token text, p_key uuid, p_text text, p_source text, p_ops jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.api_user(p_token, array['shortcut', 'mcp']);
  k uuid := coalesce(p_key, gen_random_uuid());
  prev public.captures;
  o jsonb;
  v jsonb;
  rid uuid;
  pid uuid;
  undo_ops jsonb := '[]';
  before_row jsonb;
begin
  -- Aynı kullanıcının eşzamanlı istekleri sıraya girer; mükerrer denetimi yarışa açık kalmaz
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 42));
  select * into prev from public.captures c where c.user_id = uid
    and (c.key = k or (p_key is null and c.text = left(p_text, 2000) and c.source = p_source and c.undone_at is null and c.created_at > now() - interval '30 seconds'))
    order by c.created_at desc limit 1;
  if found then return prev.result || jsonb_build_object('key', prev.key, 'duplicate', true); end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) not between 1 and 20 then
    raise exception 'bad ops' using errcode = '22023';
  end if;

  for o in select * from jsonb_array_elements(p_ops) loop
    v := o -> 'values';
    rid := (o ->> 'id')::uuid;
    if o ->> 'op' = 'insert' then
      select p.id into pid from public.projects p where p.id = (v ->> 'project_id')::uuid and p.user_id = uid;
      if o ->> 'table' = 'tasks' then
        insert into public.tasks (id, user_id, project_id, title, description, priority, due_at, remind_at, recurrence, location, tags)
        values (rid, uid, pid, v ->> 'title', coalesce(v ->> 'description', ''), coalesce((v ->> 'priority')::smallint, 0),
          (v ->> 'due_at')::timestamptz, (v ->> 'remind_at')::timestamptz, v ->> 'recurrence', coalesce(v ->> 'location', ''),
          array(select jsonb_array_elements_text(coalesce(v -> 'tags', '[]'))));
      elsif o ->> 'table' = 'events' then
        insert into public.events (id, user_id, project_id, title, description, location, starts_at, ends_at, remind_at, recurrence, tags)
        values (rid, uid, pid, v ->> 'title', coalesce(v ->> 'description', ''), coalesce(v ->> 'location', ''),
          (v ->> 'starts_at')::timestamptz, (v ->> 'ends_at')::timestamptz, (v ->> 'remind_at')::timestamptz, v ->> 'recurrence',
          array(select jsonb_array_elements_text(coalesce(v -> 'tags', '[]'))));
      elsif o ->> 'table' = 'notes' then
        insert into public.notes (id, user_id, project_id, title, content, tags)
        values (rid, uid, pid, coalesce(v ->> 'title', ''), coalesce(v ->> 'content', ''),
          array(select jsonb_array_elements_text(coalesce(v -> 'tags', '[]'))));
      else raise exception 'bad table' using errcode = '22023';
      end if;
      undo_ops := undo_ops || jsonb_build_object('op', 'delete', 'table', o ->> 'table', 'id', rid);
    elsif o ->> 'op' = 'update' and o ->> 'table' = 'tasks' then
      select jsonb_build_object('due_at', t.due_at, 'remind_at', t.remind_at, 'status', t.status, 'completed_at', t.completed_at)
        into before_row from public.tasks t where t.id = rid and t.user_id = uid for update;
      if not found then raise exception 'not found' using errcode = 'P0002'; end if;
      update public.tasks t set
        due_at = case when v ? 'due_at' then (v ->> 'due_at')::timestamptz else t.due_at end,
        remind_at = case when v ? 'remind_at' then (v ->> 'remind_at')::timestamptz else t.remind_at end,
        status = coalesce(v ->> 'status', t.status),
        completed_at = case when v ->> 'status' = 'done' then now() when v ? 'status' then null else t.completed_at end
      where t.id = rid and t.user_id = uid;
      undo_ops := undo_ops || jsonb_build_object('op', 'restore', 'table', 'tasks', 'id', rid, 'values', before_row);
    elsif o ->> 'op' = 'update' and o ->> 'table' = 'events' then
      select jsonb_build_object('starts_at', e.starts_at, 'ends_at', e.ends_at, 'remind_at', e.remind_at)
        into before_row from public.events e where e.id = rid and e.user_id = uid for update;
      if not found then raise exception 'not found' using errcode = 'P0002'; end if;
      update public.events e set
        starts_at = coalesce((v ->> 'starts_at')::timestamptz, e.starts_at),
        ends_at = coalesce((v ->> 'ends_at')::timestamptz, e.ends_at),
        remind_at = case when v ? 'remind_at' then (v ->> 'remind_at')::timestamptz else e.remind_at end
      where e.id = rid and e.user_id = uid;
      undo_ops := undo_ops || jsonb_build_object('op', 'restore', 'table', 'events', 'id', rid, 'values', before_row);
    else raise exception 'bad op' using errcode = '22023';
    end if;
  end loop;

  insert into public.captures (user_id, key, text, source, result, undo)
  values (uid, k, left(p_text, 2000), left(coalesce(p_source, 'app'), 20), p_result, undo_ops);
  return p_result || jsonb_build_object('key', k);
end $$;

/* Daha önce işlenmiş kayıt: yeniden denemede çözümleme ve yapay zekâ çağrısı yapılmadan aynı sonuç döner. */
create or replace function public.api_captured(p_token text, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['shortcut', 'mcp']);
begin
  return (select c.result || jsonb_build_object('key', c.key, 'duplicate', true) from public.captures c where c.user_id = uid and c.key = p_key);
end $$;

create or replace function public.api_undo(p_token text, p_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.api_user(p_token, array['shortcut', 'mcp']);
  ops jsonb;
  o jsonb;
  v jsonb;
begin
  update public.captures set undone_at = now() where user_id = uid and key = p_key and undone_at is null returning undo into ops;
  if not found then return false; end if;
  for o in select * from jsonb_array_elements(ops) loop
    v := o -> 'values';
    if o ->> 'op' = 'delete' then
      if o ->> 'table' = 'tasks' then delete from public.tasks where id = (o ->> 'id')::uuid and user_id = uid;
      elsif o ->> 'table' = 'events' then delete from public.events where id = (o ->> 'id')::uuid and user_id = uid;
      else delete from public.notes where id = (o ->> 'id')::uuid and user_id = uid;
      end if;
    elsif o ->> 'table' = 'tasks' then
      update public.tasks set due_at = (v ->> 'due_at')::timestamptz, remind_at = (v ->> 'remind_at')::timestamptz,
        status = v ->> 'status', completed_at = (v ->> 'completed_at')::timestamptz
      where id = (o ->> 'id')::uuid and user_id = uid;
    else
      update public.events set starts_at = (v ->> 'starts_at')::timestamptz, ends_at = (v ->> 'ends_at')::timestamptz,
        remind_at = (v ->> 'remind_at')::timestamptz
      where id = (o ->> 'id')::uuid and user_id = uid;
    end if;
  end loop;
  return true;
end $$;

/* Okuma ucu: birleşik ajandanın ham verisi (widget, televizyon, takvim, MCP). */
create or replace function public.api_feed(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['mcp', 'feed', 'calendar']);
begin
  return jsonb_build_object(
    'timezone', (select s.timezone from public.settings s where s.user_id = uid),
    'show_exams', (select s.show_exams from public.settings s where s.user_id = uid),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)) from public.projects p where p.user_id = uid), '[]'),
    'tasks', coalesce((select jsonb_agg(x) from (
      select t.id, t.project_id, t.title, t.description, t.status, t.priority, t.due_at, t.remind_at, t.recurrence, t.location, t.tags, t.created_at
      from public.tasks t where t.user_id = uid and t.status <> 'done' order by t.due_at nulls last, t.created_at desc limit 300) x), '[]'),
    'events', coalesce((select jsonb_agg(x) from (
      select e.id, e.project_id, e.title, e.description, e.location, e.tags, e.starts_at, e.ends_at, e.remind_at, e.recurrence, e.created_at
      from public.events e where e.user_id = uid and e.ends_at > now() - interval '60 days' order by e.starts_at limit 500) x), '[]'),
    'lessons', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id') from public.lessons l
      join public.schedules sc on sc.id = l.schedule_id and sc.is_primary where l.user_id = uid), '[]'),
    'exams', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id') from public.exams x where x.user_id = uid and x.exam_date >= current_date - 1), '[]'),
    'birthdays', coalesce((select jsonb_agg(to_jsonb(b) - 'user_id') from public.birthdays b where b.user_id = uid), '[]')
  );
end $$;

create or replace function public.api_notes(p_token text, p_query text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['mcp']);
begin
  return coalesce((select jsonb_agg(x) from (
    select n.id, n.title, left(n.content, 1500) as content, n.project_id, n.updated_at from public.notes n
    where n.user_id = uid and (coalesce(p_query, '') = '' or position(lower(p_query) in lower(n.title || ' ' || n.content)) > 0)
    order by n.pinned desc, n.updated_at desc limit 20) x), '[]');
end $$;

revoke execute on function public.create_api_token(text, text) from public, anon;
grant execute on function public.create_api_token(text, text) to authenticated;
revoke execute on function private.api_user(text, text[]) from public, anon, authenticated;
do $$
declare f text;
begin
  -- anon çağrısı ancak geçerli bir erişim anahtarıyla sonuç verir (private.api_user denetler)
  foreach f in array array['api_context(text)', 'api_capture(text, uuid, text, text, jsonb, jsonb)', 'api_captured(text, uuid)', 'api_undo(text, uuid)', 'api_feed(text)', 'api_notes(text, text)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Tekrarlama
-- ---------------------------------------------------------------------------
create or replace function private.next_occurrence(p_at timestamptz, p_rule text, p_tz text, p_after timestamptz)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  base timestamp := p_at at time zone p_tz;
  freq text := substring(p_rule from 'FREQ=([A-Z]+)');
  step int := greatest(coalesce(substring(p_rule from 'INTERVAL=([0-9]{1,3})')::int, 1), 1);
  days text := substring(p_rule from 'BYDAY=([A-Z,]+)');
  mday int := coalesce(substring(p_rule from 'BYMONTHDAY=([0-9]{1,2})')::int, extract(day from base)::int);
  m timestamp;
  cand timestamp;
begin
  for i in 1..4000 loop
    if freq = 'WEEKLY' and days is not null then
      cand := base + make_interval(days => i);
      continue when not (array['MO','TU','WE','TH','FR','SA','SU'])[extract(isodow from cand)::int] = any(string_to_array(days, ','));
    elsif freq = 'DAILY' then cand := base + make_interval(days => i * step);
    elsif freq = 'WEEKLY' then cand := base + make_interval(days => 7 * i * step);
    elsif freq = 'MONTHLY' then
      -- 31'inde tekrarlayan kayıt kısa aylarda son güne çekilir, sonraki ay yine 31'ine döner
      m := date_trunc('month', base) + make_interval(months => i * step);
      cand := m + make_interval(days => least(mday, extract(day from m + interval '1 month' - interval '1 day')::int) - 1) + base::time;
    else cand := base + make_interval(years => i * step);
    end if;
    if cand at time zone p_tz > p_after then return cand at time zone p_tz; end if;
  end loop;
  return null;
end $$;

create or replace function private.task_recurrence()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anchor timestamptz := coalesce(new.due_at, new.remind_at);
  nxt timestamptz;
begin
  if new.status = 'done' and old.status <> 'done' and new.recurrence is not null and anchor is not null then
    nxt := private.next_occurrence(anchor, new.recurrence,
      coalesce((select s.timezone from public.settings s where s.user_id = new.user_id), 'Europe/Istanbul'), greatest(now(), anchor));
    if nxt is not null then
      insert into public.tasks (user_id, project_id, title, description, priority, due_at, remind_at, recurrence, location, tags, recurs_from)
      values (new.user_id, new.project_id, new.title, new.description, new.priority,
        case when new.due_at is not null then nxt end, new.remind_at + (nxt - anchor), new.recurrence, new.location, new.tags, new.id);
    end if;
  elsif old.status = 'done' and new.status <> 'done' then
    -- Tamamlama geri alındı: doğan sonraki görev de kalkar
    delete from public.tasks where recurs_from = new.id and status <> 'done';
  end if;
  return null;
end $$;
create trigger tasks_recurrence after update of status on public.tasks
  for each row execute function private.task_recurrence();

-- Tekrarlayan etkinlik bitince bir sonraki tarihe taşınır (takvim aboneliği RRULE'u ayrıca görür).
create or replace function private.roll_events()
returns void language sql security definer set search_path = '' as $$
  update public.events e set starts_at = n.nxt, ends_at = n.nxt + (e.ends_at - e.starts_at), remind_at = e.remind_at + (n.nxt - e.starts_at)
  from (
    select x.id, private.next_occurrence(x.starts_at, x.recurrence, s.timezone, now()) as nxt
    from public.events x join public.settings s on s.user_id = x.user_id
    where x.recurrence is not null and x.ends_at < now()
  ) n where n.id = e.id and n.nxt is not null;
$$;

-- ---------------------------------------------------------------------------
-- Bildirimler: etkinlik hatırlatmaları + dakikalık hassasiyet
-- ---------------------------------------------------------------------------
create or replace function public.collect_event_notifications()
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  with cand as (
    select e.user_id, e.id as ref_id, 'r:' || extract(epoch from e.remind_at)::bigint as slot, e.title as title,
      to_char(e.starts_at at time zone s.timezone, case when (e.starts_at at time zone s.timezone)::date = (now() at time zone s.timezone)::date then 'HH24.MI' else 'DD.MM HH24.MI' end)
        || case when e.location <> '' then ' · ' || e.location else '' end as body
    from public.events e join public.settings s on s.user_id = e.user_id
    where s.notify_tasks and e.remind_at <= now() and e.remind_at > now() - interval '30 minutes' and e.ends_at > now()
  ), fresh as (
    insert into public.notification_log (user_id, kind, ref_id, slot)
    select c.user_id, 'event', c.ref_id, c.slot from cand c
    on conflict (kind, ref_id, slot) do nothing returning ref_id, slot
  )
  select c.user_id, c.title, c.body, '/ajanda'::text, 'event:' || c.ref_id
  from cand c join fresh f on f.ref_id = c.ref_id and f.slot = c.slot;
$$;
revoke execute on function public.collect_event_notifications() from public, anon, authenticated;
grant execute on function public.collect_event_notifications() to service_role;

-- 5 dakikalık genel tarama sürer; bu iş yalnızca vakti gelmiş, henüz gönderilmemiş hatırlatma varsa işlevi çağırır.
create or replace function private.notify_if_due()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.tasks t where t.status <> 'done' and t.remind_at <= now() and t.remind_at > now() - interval '30 minutes'
      and not exists (select 1 from public.notification_log l where l.kind = 'task' and l.ref_id = t.id and l.slot = 'r:' || extract(epoch from t.remind_at)::bigint)
  ) or exists (
    select 1 from public.events e where e.remind_at <= now() and e.remind_at > now() - interval '30 minutes' and e.ends_at > now()
      and not exists (select 1 from public.notification_log l where l.kind = 'event' and l.ref_id = e.id and l.slot = 'r:' || extract(epoch from e.remind_at)::bigint)
  ) then
    perform private.call_notify();
  end if;
end $$;
select cron.schedule('novera-reminders', '* * * * *', 'select private.notify_if_due()');
select cron.schedule('novera-roll-events', '*/10 * * * *', 'select private.roll_events()');

create or replace function private.prune_notification_log()
returns void language sql security definer set search_path = '' as $$
  delete from public.notification_log where sent_at < now() - interval '60 days';
  delete from public.captures where created_at < now() - interval '30 days';
$$;
