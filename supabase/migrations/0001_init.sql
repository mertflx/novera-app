-- Novera — şema, satır düzeyi güvenlik (RLS) ve bildirim altyapısı.
-- İlke: her satır sahibine aittir; anon rolünün hiçbir tabloya erişimi yoktur.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tek sahip kilidi: ilk hesap oluşturulduktan sonra yeni kayıt kabul edilmez.
-- ---------------------------------------------------------------------------
create or replace function private.enforce_single_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'Bu Novera zaten bir sahibe bağlı.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists enforce_single_owner on auth.users;
create trigger enforce_single_owner before insert on auth.users
  for each row execute function private.enforce_single_owner();

-- ---------------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------------
create table public.settings (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  city_name text check (char_length(city_name) <= 80),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  timezone text not null default 'Europe/Istanbul' check (char_length(timezone) <= 64),
  notify_tasks boolean not null default true,
  notify_lessons boolean not null default true,
  notify_birthdays boolean not null default true,
  lesson_lead_minutes int not null default 15 check (lesson_lead_minutes between 5 and 120)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#A78BFA' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  description text not null default '' check (char_length(description) <= 5000),
  status text not null default 'todo' check (status in ('todo', 'doing', 'waiting', 'done')),
  priority smallint not null default 0 check (priority between 0 and 2),
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  title text not null default '' check (char_length(title) <= 200),
  content text not null default '' check (char_length(content) <= 100000),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#A78BFA' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
-- Kullanıcı başına en fazla bir ana program
create unique index schedules_one_primary on public.schedules (user_id) where is_primary;

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  schedule_id uuid not null references public.schedules on delete cascade,
  day smallint not null check (day between 1 and 7), -- 1 = Pazartesi
  start_time time not null,
  end_time time not null,
  title text not null check (char_length(title) between 1 and 120),
  room text not null default '' check (char_length(room) <= 60),
  check (end_time > start_time)
);

create table public.birthdays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  month smallint not null check (month between 1 and 12),
  day smallint not null check (day between 1 and 31),
  year smallint check (year between 1900 and 2100),
  note text not null default '' check (char_length(note) <= 300)
);

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9.\-=^]{1,15}$'),
  name text not null default '' check (char_length(name) <= 80),
  quantity numeric not null check (quantity > 0),
  avg_cost numeric check (avg_cost >= 0),
  created_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_agent text not null default '' check (char_length(user_agent) <= 200),
  created_at timestamptz not null default now()
);

-- Aynı hatırlatmanın iki kez gönderilmesini önler. İstemciler erişemez.
create table public.notification_log (
  user_id uuid not null references auth.users on delete cascade,
  kind text not null,
  ref_id uuid not null,
  slot text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref_id, slot)
);

create index on public.tasks (user_id, status, due_at);
create index on public.notes (user_id, updated_at desc);
create index on public.lessons (schedule_id, day, start_time);
create index on public.projects (user_id);
create index on public.schedules (user_id);
create index on public.birthdays (user_id);
create index on public.holdings (user_id);
create index on public.push_subscriptions (user_id);
create index on public.tasks (project_id);
create index on public.notes (project_id);
create index on public.lessons (user_id);
create index on public.notification_log (user_id);

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger notes_touch before update on public.notes
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Yetkiler + RLS: yalnızca giriş yapmış kullanıcı, yalnızca kendi satırları.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['projects', 'tasks', 'notes', 'schedules', 'lessons', 'birthdays', 'holdings', 'push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "owner" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

alter table public.settings enable row level security;
alter table public.settings force row level security;
grant select, update on public.settings to authenticated;
create policy "owner read" on public.settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner update" on public.settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Politika yok = hiçbir istemci erişemez (yalnızca sunucu tarafı işlevler).
alter table public.notification_log enable row level security;

-- Bir derse başkasının programı bağlanamasın
create or replace function private.check_lesson_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.schedules s where s.id = new.schedule_id and s.user_id = new.user_id) then
    raise exception 'schedule does not belong to user';
  end if;
  return new;
end $$;
create trigger lessons_owner before insert or update on public.lessons
  for each row execute function private.check_lesson_owner();

-- ---------------------------------------------------------------------------
-- Hesap başlatma: ayar satırını oluşturur.
-- ---------------------------------------------------------------------------
create or replace function public.init_account()
returns public.settings language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  result public.settings;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.settings (user_id) values (uid) on conflict do nothing;
  select * into result from public.settings where user_id = uid;
  return result;
end $$;
revoke execute on function public.init_account() from public, anon;
grant execute on function public.init_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Canlı eşitleme (Realtime)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.projects, public.tasks, public.notes, public.schedules, public.lessons, public.birthdays, public.holdings;

-- ---------------------------------------------------------------------------
-- Bildirimler: gönderilmesi gereken hatırlatmaları toplar ve günlüğe işler.
-- Yalnızca service_role çağırabilir (notify edge function).
-- ---------------------------------------------------------------------------
create table private.secrets (key text primary key, value text not null);

create or replace function public.collect_due_notifications()
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  with cand as (
    -- Görev: bitişe 1 saatten az kaldı
    select t.user_id, 'task'::text as kind, t.id as ref_id,
           'h1:' || extract(epoch from t.due_at)::bigint as slot,
           'Görev yaklaşıyor'::text as title,
           t.title || ' · ' || to_char(t.due_at at time zone s.timezone, 'HH24:MI') as body,
           '/gorevler'::text as url
    from public.tasks t join public.settings s on s.user_id = t.user_id
    where s.notify_tasks and t.status <> 'done'
      and t.due_at > now() and t.due_at <= now() + interval '60 minutes'
    union all
    -- Görev: bitişe 24 saatten az kaldı
    select t.user_id, 'task', t.id,
           'd1:' || extract(epoch from t.due_at)::bigint,
           'Yarına yetişmesi gereken görev',
           t.title || ' · ' || to_char(t.due_at at time zone s.timezone, 'DD.MM HH24:MI'),
           '/gorevler'
    from public.tasks t join public.settings s on s.user_id = t.user_id
    where s.notify_tasks and t.status <> 'done'
      and t.due_at > now() + interval '60 minutes' and t.due_at <= now() + interval '24 hours'
    union all
    -- Ders: ana programdaki ders başlamak üzere
    select l.user_id, 'lesson', l.id,
           to_char(now() at time zone s.timezone, 'YYYY-MM-DD'),
           'Ders başlıyor',
           l.title || ' · ' || to_char(l.start_time, 'HH24:MI') || case when l.room <> '' then ' · ' || l.room else '' end,
           '/dersler'
    from public.lessons l
      join public.schedules sc on sc.id = l.schedule_id and sc.is_primary
      join public.settings s on s.user_id = l.user_id
    where s.notify_lessons
      and l.day = extract(isodow from now() at time zone s.timezone)
      and l.start_time > (now() at time zone s.timezone)::time
      and l.start_time <= ((now() at time zone s.timezone) + make_interval(mins => s.lesson_lead_minutes))::time
      and (now() at time zone s.timezone)::time < ((now() at time zone s.timezone) + make_interval(mins => s.lesson_lead_minutes))::time
    union all
    -- Doğum günü: bugün (09:00'dan sonra)
    select b.user_id, 'birthday', b.id,
           to_char(now() at time zone s.timezone, 'YYYY') || '-d0',
           'Bugün doğum günü 🎂',
           b.name || ' bugün doğmuş. Kutlamayı unutma!',
           '/dogum-gunleri'
    from public.birthdays b join public.settings s on s.user_id = b.user_id
    where s.notify_birthdays
      and b.month = extract(month from now() at time zone s.timezone)
      and b.day = extract(day from now() at time zone s.timezone)
      and (now() at time zone s.timezone)::time >= time '09:00'
    union all
    -- Doğum günü: yarın (18:00'den sonra)
    select b.user_id, 'birthday', b.id,
           to_char((now() at time zone s.timezone) + interval '1 day', 'YYYY') || '-d1',
           'Yarın doğum günü',
           b.name || ' yarın doğum gününü kutluyor.',
           '/dogum-gunleri'
    from public.birthdays b join public.settings s on s.user_id = b.user_id
    where s.notify_birthdays
      and b.month = extract(month from (now() at time zone s.timezone) + interval '1 day')
      and b.day = extract(day from (now() at time zone s.timezone) + interval '1 day')
      and (now() at time zone s.timezone)::time >= time '18:00'
  ),
  fresh as (
    insert into public.notification_log (user_id, kind, ref_id, slot)
    select c.user_id, c.kind, c.ref_id, c.slot from cand c
    on conflict (kind, ref_id, slot) do nothing
    returning kind, ref_id, slot
  )
  select c.user_id, c.title, c.body, c.url, c.kind || ':' || c.ref_id
  from cand c join fresh f on f.kind = c.kind and f.ref_id = c.ref_id and f.slot = c.slot;
$$;

create or replace function public.notify_config()
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from private.secrets;
$$;

revoke execute on function public.collect_due_notifications() from public, anon, authenticated;
revoke execute on function public.notify_config() from public, anon, authenticated;
grant execute on function public.collect_due_notifications() to service_role;
grant execute on function public.notify_config() to service_role;
grant select, delete on public.push_subscriptions to service_role;

-- Eski günlük kayıtlarını temizle (60 gün)
create or replace function private.prune_notification_log()
returns void language sql security definer set search_path = '' as $$
  delete from public.notification_log where sent_at < now() - interval '60 days';
$$;

-- VAPID anahtar çifti ilk çalıştırmada edge function içinde üretilir ve yalnızca burada saklanır.
create or replace function public.notify_store_vapid(pub text, priv text)
returns void language sql security definer set search_path = '' as $$
  insert into private.secrets (key, value) values ('vapid_public_key', pub), ('vapid_private_key', priv)
  on conflict (key) do nothing;
$$;
revoke execute on function public.notify_store_vapid(text, text) from public, anon, authenticated;
grant execute on function public.notify_store_vapid(text, text) to service_role;

-- Tarayıcının abone olabilmesi için açık anahtar (gizli değildir).
create or replace function public.vapid_public_key()
returns text language sql security definer set search_path = '' as $$
  select value from private.secrets where key = 'vapid_public_key';
$$;
revoke execute on function public.vapid_public_key() from public, anon;
grant execute on function public.vapid_public_key() to authenticated;
