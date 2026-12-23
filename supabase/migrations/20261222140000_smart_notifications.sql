-- Akıllı hatırlatmalar: sessiz saatler, sabah özeti, sınav bildirimleri, birleştirme.
-- Canlı toplayıcıya bağlanması bir sonraki geçişte (…_switch): önce bu işlev tek başına sınanabilir.
-- Her bildirimin sınırlı bir gönderim penceresi vardır: kaçan çalışma telafi edilir, eski kayıtlar topluca yağmaz.
-- Eski 'r:', 'h1:', 'd1:', ders ve doğum günü günlük anahtarları aynen korunur.

alter table public.settings
  add column notify_exams boolean not null default true,
  add column notify_digest boolean not null default true,
  add column digest_hour smallint not null default 8 check (digest_hour between 0 and 23),
  add column quiet_start smallint not null default 23 check (quiet_start between 0 and 23),
  add column quiet_end smallint not null default 8 check (quiet_end between 0 and 23); -- başlangıç = bitiş: kapalı
grant update (notify_exams, notify_digest, digest_hour, quiet_start, quiet_end) on public.settings to authenticated;

create function private.in_quiet(p_local timestamp, p_start int, p_end int)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_start = p_end then false
    when p_start < p_end then extract(hour from p_local) >= p_start and extract(hour from p_local) < p_end
    else extract(hour from p_local) >= p_start or extract(hour from p_local) < p_end
  end;
$$;

/*
 * p_target anına ait otomatik bildirim şu an (p_now) gönderilebilir mi?
 * Sessiz saate denk gelen bildirim, sessizlik başlamadan hemen önceye alınır; o an kaçtıysa sessizlik bitince gider.
 * p_prefer_after: sessizlik bitimi son tarihten önceyse doğrudan o an beklenir.
 * Son tarihten sonra hiçbir zaman gönderilmez.
 */
create function private.notice_due(p_now timestamptz, p_target timestamptz, p_deadline timestamptz, p_tz text,
  p_start int, p_end int, p_prefer_after boolean, p_grace interval default interval '3 hours')
returns boolean language plpgsql stable set search_path = '' as $$
declare
  t timestamp := p_target at time zone p_tz;
  probe timestamp := (p_target at time zone p_tz) + interval '10 minutes';
  qs timestamp;
  qe timestamp;
  after_at timestamptz;
begin
  if p_now >= p_deadline or private.in_quiet(p_now at time zone p_tz, p_start, p_end) then
    return false;
  end if;
  -- Sessizliğin hemen öncesine denk gelen hedef de (cron payı) öne alınır
  if not private.in_quiet(t, p_start, p_end) and not private.in_quiet(probe, p_start, p_end) then
    return p_now >= p_target and p_now < p_target + p_grace;
  end if;
  qs := date_trunc('day', probe) + make_interval(hours => p_start);
  if qs > probe then qs := qs - interval '1 day'; end if;
  qe := date_trunc('day', qs) + make_interval(hours => p_end);
  if qe <= qs then qe := qe + interval '1 day'; end if;
  after_at := qe at time zone p_tz;
  if p_prefer_after and private.in_quiet(t, p_start, p_end) and after_at < p_deadline then
    return p_now >= after_at and p_now < after_at + p_grace;
  end if;
  return p_now >= (qs - interval '10 minutes') at time zone p_tz and p_now < after_at + p_grace;
end $$;

create function private.day_word(p_day date, p_today date)
returns text language sql immutable set search_path = '' as $$
  select case p_day - p_today when 0 then 'bugün' when 1 then 'yarın' else to_char(p_day, 'DD.MM') end;
$$;

create function public.collect_smart_notifications(p_now timestamptz default now())
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  with u as (
    select s.*, p_now at time zone s.timezone as local_now, (p_now at time zone s.timezone)::date as today
    from public.settings s
  ),
  -- Açık ve tarihli görevler
  tk as (
    select u.user_id, t.id, t.title, t.due_at, t.remind_at, u.timezone as tz, u.quiet_start as qs, u.quiet_end as qe,
           u.today, u.notify_digest, d.due::date as due_day, to_char(d.due, 'HH24.MI') as hm,
           to_char(d.due, 'HH24:MI') = '23:59' as date_only -- src/lib/capture/time.ts NO_TIME
    from public.tasks t
      join u on u.user_id = t.user_id
      cross join lateral (select t.due_at at time zone u.timezone as due) d
    where u.notify_tasks and t.status <> 'done' and t.due_at is not null
      and t.due_at > p_now - interval '3 days' and t.due_at < p_now + interval '3 days'
  ),
  -- Hızlı kayıt saatli göreve hatırlatmayı bitiş anına kurar; o, yaklaşma uyarılarının yerine geçmez
  auto_task as (
    -- Saatli görev: yaklaşık 24 saat kala
    select k.*, 'd1:' || extract(epoch from k.due_at)::bigint as slot, 'd1' as step from tk k
    where (k.remind_at is null or k.remind_at >= k.due_at) and not k.date_only and p_now < k.due_at - interval '75 minutes'
      and private.notice_due(p_now, k.due_at - interval '24 hours', k.due_at, k.tz, k.qs, k.qe, false)
    union all
    -- Saatli görev: 1 saat kala
    select k.*, 'h1:' || extract(epoch from k.due_at)::bigint, 'h1' from tk k
    where (k.remind_at is null or k.remind_at >= k.due_at) and not k.date_only
      and private.notice_due(p_now, k.due_at - interval '1 hour', k.due_at, k.tz, k.qs, k.qe, true)
    union all
    -- Yalnızca tarihli görev: önceki akşam
    select k.*, 'de:' || extract(epoch from k.due_at)::bigint, 'de' from tk k
    where k.remind_at is null and k.date_only
      and private.notice_due(p_now, (k.due_day - 1 + time '19:00') at time zone k.tz, (k.due_day + time '00:00') at time zone k.tz,
        k.tz, k.qs, k.qe, false, interval '4 hours')
    union all
    -- Yalnızca tarihli görev: o sabah (sabah özeti açıksa özetin içinde)
    select k.*, 'dm:' || extract(epoch from k.due_at)::bigint, 'dm' from tk k
    where k.remind_at is null and k.date_only and not k.notify_digest
      and private.notice_due(p_now, (k.due_day + time '09:00') at time zone k.tz, k.due_at, k.tz, k.qs, k.qe, true)
    union all
    -- Geciken görev: ertesi sabah, bir kez
    select k.*, 'o:' || extract(epoch from k.due_at)::bigint, 'o' from tk k
    where k.due_at < p_now
      and private.notice_due(p_now, (k.due_day + 1 + time '09:00') at time zone k.tz, 'infinity', k.tz, k.qs, k.qe, true)
  ),
  ex as (
    select u.user_id, x.id, x.title, x.room, x.exam_date, x.start_time, u.timezone as tz, u.quiet_start as qs, u.quiet_end as qe, u.today,
           case x.kind when 'vize' then 'Vize' when 'final' then 'Final' when 'butunleme' then 'Bütünleme' when 'quiz' then 'Quiz' else 'Sınav' end as label,
           coalesce(to_char(x.start_time, 'HH24.MI'), '') as hm,
           (x.exam_date + x.start_time) at time zone u.timezone as starts_at
    from public.exams x join u on u.user_id = x.user_id
    where u.show_exams and u.notify_exams and x.exam_date between u.today and u.today + 9
  ),
  auto_exam as (
    select e.*, 'w:' || e.exam_date as slot, 'w' as step from ex e
    where private.notice_due(p_now, (e.exam_date - 7 + time '10:00') at time zone e.tz, (e.exam_date - 6 + time '00:00') at time zone e.tz, e.tz, e.qs, e.qe, true)
    union all
    select e.*, 'eve:' || e.exam_date, 'eve' from ex e
    where private.notice_due(p_now, (e.exam_date - 1 + time '19:00') at time zone e.tz, (e.exam_date + time '00:00') at time zone e.tz,
      e.tz, e.qs, e.qe, false, interval '4 hours')
    union all
    select e.*, 'h2:' || e.exam_date || 'T' || e.start_time, 'h2' from ex e
    where e.start_time is not null
      and private.notice_due(p_now, e.starts_at - interval '2 hours', e.starts_at, e.tz, e.qs, e.qe, true)
  ),
  today_items as (
    select u.user_id, 'ders' as what, 1 as ord, l.start_time as at_time, l.title as name
    from u join public.schedules sc on sc.user_id = u.user_id and sc.is_primary
      join public.lessons l on l.schedule_id = sc.id and l.day = extract(isodow from u.today)
    union all
    select u.user_id, 'sınav', 2, x.start_time, x.title
    from u join public.exams x on x.user_id = u.user_id and x.exam_date = u.today
    where u.show_exams
    union all
    select u.user_id, 'etkinlik', 3,
           case when (e.starts_at at time zone u.timezone)::date = u.today and (e.starts_at at time zone u.timezone)::time <> time '00:00'
             then (e.starts_at at time zone u.timezone)::time end, e.title
    from u join public.events e on e.user_id = u.user_id
      and (e.starts_at at time zone u.timezone)::date <= u.today
      and ((e.ends_at - interval '1 second') at time zone u.timezone)::date >= u.today
    union all
    select u.user_id, 'görev', 4, nullif((t.due_at at time zone u.timezone)::time(0), time '23:59'), t.title
    from u join public.tasks t on t.user_id = u.user_id and t.status <> 'done'
      and (t.due_at at time zone u.timezone)::date = u.today
  ),
  cand (user_id, kind, ref_id, slot, grp, title, body, url, tag, name, gtitle, gurl, sort_at) as (
    -- Kullanıcının seçtiği hatırlatma anı: sessiz saatte de, tek tek
    select u.user_id, 'task'::text, t.id, 'r:' || extract(epoch from t.remind_at)::bigint, null::text,
           'Hatırlatma'::text,
           t.title || case when t.due_at is not null then ' · ' || to_char(t.due_at at time zone u.timezone,
             case when to_char(t.due_at at time zone u.timezone, 'HH24:MI') = '23:59' then 'DD.MM' else 'DD.MM HH24:MI' end) else '' end,
           '/gorevler?gorev=' || t.id, 'task:' || t.id, t.title, null::text, null::text, t.remind_at
    from public.tasks t join u on u.user_id = t.user_id
    where u.notify_tasks and t.status <> 'done' and t.remind_at <= p_now and t.remind_at > p_now - interval '30 minutes'
    union all
    select u.user_id, 'event', e.id, 'r:' || extract(epoch from e.remind_at)::bigint, null, e.title,
           to_char(e.starts_at at time zone u.timezone, case when (e.starts_at at time zone u.timezone)::date = u.today then 'HH24.MI' else 'DD.MM HH24.MI' end)
             || case when e.location <> '' then ' · ' || e.location else '' end,
           '/ajanda', 'event:' || e.id, e.title, null, null, e.remind_at
    from public.events e join u on u.user_id = e.user_id
    where u.notify_tasks and e.remind_at <= p_now and e.remind_at > p_now - interval '30 minutes' and e.ends_at > p_now
    union all
    select a.user_id, 'task', a.id, a.slot,
           a.step || ':' || private.day_word(a.due_day, a.today),
           case when a.step = 'o' then 'Görevin süresi geçti'
             else 'Görev ' || private.day_word(a.due_day, a.today) || ' bitiyor' || case when a.date_only then '' else ' · ' || a.hm end end,
           a.title, '/gorevler?gorev=' || a.id, 'task:' || a.id || ':' || a.step,
           a.title || case when a.date_only or a.step = 'o' then '' else ' (' || a.hm || ')' end,
           case when a.step = 'o' then 'görevin süresi geçti' else 'görev ' || private.day_word(a.due_day, a.today) || ' bitiyor' end,
           '/gorevler', a.due_at
    from auto_task a
    union all
    -- Öğleden önce başlayan etkinlik: önceki akşam (hatırlatması zaten o akşamsa atlanır)
    select u.user_id, 'event', e.id, 'eve:' || extract(epoch from e.starts_at)::bigint, 'event-eve:' || private.day_word(d.s::date, u.today),
           'Etkinlik ' || private.day_word(d.s::date, u.today) || case when d.s::time = time '00:00' then '' else ' · ' || to_char(d.s, 'HH24.MI') end,
           e.title || case when e.location <> '' then ' · ' || e.location else '' end,
           '/ajanda', 'event:' || e.id || ':eve', e.title, 'etkinlik ' || private.day_word(d.s::date, u.today), '/ajanda', e.starts_at
    from public.events e
      join u on u.user_id = e.user_id
      cross join lateral (select e.starts_at at time zone u.timezone as s) d
    where u.notify_tasks and e.starts_at > p_now and e.starts_at < p_now + interval '2 days' and d.s::time < time '12:00'
      and not coalesce((e.remind_at at time zone u.timezone) >= d.s::date - 1 + time '17:00'
        and (e.remind_at at time zone u.timezone) < d.s::date + time '00:00', false)
      and private.notice_due(p_now, (d.s::date - 1 + time '19:00') at time zone u.timezone, (d.s::date + time '00:00') at time zone u.timezone,
        u.timezone, u.quiet_start, u.quiet_end, false, interval '4 hours')
    union all
    select a.user_id, 'exam', a.id, a.slot, 'exam-' || a.step || ':' || a.exam_date,
           a.label || ' ' || case when a.step = 'w' then '1 hafta sonra' else private.day_word(a.exam_date, a.today) end
             || case when a.hm = '' then '' else ' · ' || a.hm end,
           a.title || case when a.room <> '' then ' · ' || a.room else '' end,
           '/sinavlar', 'exam:' || a.id || ':' || a.step, a.title,
           'sınav ' || case when a.step = 'w' then '1 hafta sonra' else private.day_word(a.exam_date, a.today) end,
           '/sinavlar', coalesce(a.starts_at, a.exam_date::timestamp at time zone a.tz)
    from auto_exam a
    union all
    -- Sabah özeti: seçilen saatten itibaren 3 saatlik pencere; boş günde yok
    select u.user_id, 'digest', u.user_id, u.today::text, null,
           'Bugün: ' || (select string_agg(c.n || ' ' || c.what, ', ' order by c.ord)
             from (select i.what, i.ord, count(*) as n from today_items i where i.user_id = u.user_id group by i.what, i.ord) c),
           (select case when i.at_time is null then i.name else 'İlk: ' || to_char(i.at_time, 'HH24.MI') || ' ' || i.name end
             from today_items i where i.user_id = u.user_id order by i.at_time nulls last, i.ord limit 1),
           '/', 'digest:' || u.user_id, null, null, null, p_now
    from u
    where u.notify_digest
      and extract(hour from u.local_now) >= u.digest_hour and extract(hour from u.local_now) < u.digest_hour + 3
      and exists (select 1 from today_items i where i.user_id = u.user_id)
    union all
    select u.user_id, 'lesson', l.id, to_char(u.local_now, 'YYYY-MM-DD'), null, 'Ders başlıyor',
           l.title || ' · ' || to_char(l.start_time, 'HH24:MI') || case when l.room <> '' then ' · ' || l.room else '' end,
           '/dersler', 'lesson:' || l.id, l.title, null, null, p_now
    from public.lessons l
      join public.schedules sc on sc.id = l.schedule_id and sc.is_primary
      join u on u.user_id = l.user_id
    where u.notify_lessons
      and l.day = extract(isodow from u.local_now)
      and l.start_time > u.local_now::time
      and l.start_time <= (u.local_now + make_interval(mins => u.lesson_lead_minutes))::time
      and u.local_now::time < (u.local_now + make_interval(mins => u.lesson_lead_minutes))::time
    union all
    select u.user_id, 'birthday', b.id, to_char(u.local_now, 'YYYY') || '-d0', null, 'Bugün doğum günü 🎂',
           b.name || ' bugün doğmuş. Kutlamayı unutma!', '/dogum-gunleri', 'birthday:' || b.id, b.name, null, null, p_now
    from public.birthdays b join u on u.user_id = b.user_id
    where u.notify_birthdays
      and b.month = extract(month from u.local_now) and b.day = extract(day from u.local_now)
      and u.local_now::time >= time '09:00'
    union all
    select u.user_id, 'birthday', b.id, to_char(u.local_now + interval '1 day', 'YYYY') || '-d1', null, 'Yarın doğum günü',
           b.name || ' yarın doğum gününü kutluyor.', '/dogum-gunleri', 'birthday:' || b.id, b.name, null, null, p_now
    from public.birthdays b join u on u.user_id = b.user_id
    where u.notify_birthdays
      and b.month = extract(month from u.local_now + interval '1 day') and b.day = extract(day from u.local_now + interval '1 day')
      and u.local_now::time >= time '18:00'
  ),
  fresh as (
    insert into public.notification_log (user_id, kind, ref_id, slot)
    select c.user_id, c.kind, c.ref_id, c.slot from cand c
    on conflict (kind, ref_id, slot) do nothing
    returning kind, ref_id, slot
  ),
  sent as (
    select c.* from cand c join fresh f on f.kind = c.kind and f.ref_id = c.ref_id and f.slot = c.slot
  )
  select s.user_id, s.title, s.body, s.url, s.tag from sent s where s.grp is null
  union all
  -- Aynı türden birden çok otomatik bildirim tek bildirimde birleşir
  select s.user_id,
         case when count(*) = 1 then min(s.title) else count(*) || ' ' || min(s.gtitle) end,
         case when count(*) = 1 then min(s.body)
           else array_to_string((array_agg(s.name order by s.sort_at, s.name))[1:4], ', ')
             || case when count(*) > 4 then ' +' || (count(*) - 4) else '' end end,
         case when count(*) = 1 then min(s.url) else min(s.gurl) end,
         case when count(*) = 1 then min(s.tag) else 'group:' || s.grp end
  from sent s where s.grp is not null
  group by s.user_id, s.grp;
$$;

revoke execute on function private.in_quiet(timestamp, int, int) from public, anon, authenticated;
revoke execute on function private.notice_due(timestamptz, timestamptz, timestamptz, text, int, int, boolean, interval) from public, anon, authenticated;
revoke execute on function private.day_word(date, date) from public, anon, authenticated;
revoke execute on function public.collect_smart_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.collect_smart_notifications(timestamptz) to service_role;
