-- Görevlere isteğe bağlı hatırlatma zamanı. Boşsa eski davranış sürer (bitişe 24 saat ve 1 saat kala);
-- doluysa yalnızca seçilen anda bir kez bildirilir.
alter table public.tasks add column if not exists remind_at timestamptz;
create index if not exists tasks_remind_at_idx on public.tasks (remind_at) where remind_at is not null and status <> 'done';

create or replace function public.collect_due_notifications()
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  with cand as (
    -- Görev: kullanıcının seçtiği hatırlatma anı geldi (cron 5 dakikada bir; 30 dakikalık tolerans)
    select t.user_id, 'task'::text as kind, t.id as ref_id,
           'r:' || extract(epoch from t.remind_at)::bigint as slot,
           'Hatırlatma'::text as title,
           t.title || case when t.due_at is not null
             then ' · ' || to_char(t.due_at at time zone s.timezone, 'DD.MM HH24:MI') else '' end as body,
           '/gorevler'::text as url
    from public.tasks t join public.settings s on s.user_id = t.user_id
    where s.notify_tasks and t.status <> 'done'
      and t.remind_at <= now() and t.remind_at > now() - interval '30 minutes'
    union all
    -- Görev: bitişe 1 saatten az kaldı (hatırlatma seçilmemişse)
    select t.user_id, 'task', t.id,
           'h1:' || extract(epoch from t.due_at)::bigint,
           'Görev yaklaşıyor',
           t.title || ' · ' || to_char(t.due_at at time zone s.timezone, 'HH24:MI'),
           '/gorevler'
    from public.tasks t join public.settings s on s.user_id = t.user_id
    where s.notify_tasks and t.status <> 'done' and t.remind_at is null
      and t.due_at > now() and t.due_at <= now() + interval '60 minutes'
    union all
    -- Görev: bitişe 24 saatten az kaldı (hatırlatma seçilmemişse)
    select t.user_id, 'task', t.id,
           'd1:' || extract(epoch from t.due_at)::bigint,
           'Yarına yetişmesi gereken görev',
           t.title || ' · ' || to_char(t.due_at at time zone s.timezone, 'DD.MM HH24:MI'),
           '/gorevler'
    from public.tasks t join public.settings s on s.user_id = t.user_id
    where s.notify_tasks and t.status <> 'done' and t.remind_at is null
      and t.due_at > now() + interval '60 minutes' and t.due_at <= now() + interval '24 hours'
    union all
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

revoke execute on function public.collect_due_notifications() from public, anon, authenticated;
grant execute on function public.collect_due_notifications() to service_role;
