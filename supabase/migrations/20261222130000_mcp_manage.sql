-- MCP yönetim uçları: portföy, doğum günleri, ders programı, sınavlar, etkinlikler, görevler ve notlar.
-- Yalnızca 'mcp' anahtarı kabul edilir; her ifade anahtarın sahibine süzülür.

create or replace function public.api_manage_read(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['mcp']);
begin
  return jsonb_build_object(
    'timezone', coalesce((select s.timezone from public.settings s where s.user_id = uid), 'Europe/Istanbul'),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.sort_order)
      from public.projects p where p.user_id = uid), '[]'),
    'schedules', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'is_primary', s.is_primary,
        'lessons', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id' order by l.day, l.start_time)
          from public.lessons l where l.schedule_id = s.id and l.user_id = uid), '[]'))
        order by s.is_primary desc, s.created_at)
      from public.schedules s where s.user_id = uid), '[]'),
    'birthdays', coalesce((select jsonb_agg(to_jsonb(b) - 'user_id') from public.birthdays b where b.user_id = uid), '[]'),
    'exams', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.exam_date, x.start_time) from (
      select * from public.exams e where e.user_id = uid and e.exam_date >= current_date - 180
      order by e.exam_date limit 300) x), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.starts_at) from (
      select * from public.events e where e.user_id = uid and e.ends_at > now() - interval '30 days'
      order by e.starts_at limit 300) x), '[]'),
    'holdings', coalesce((select jsonb_agg(to_jsonb(h) - 'user_id' order by h.created_at)
      from public.holdings h where h.user_id = uid), '[]')
  );
end $$;

/*
 * Tek kayıt ekler, günceller ya da siler. Tablo ve sütun adları sabittir; girdiden ad üretilmez.
 * Güncellemede yalnızca p_values içinde bulunan alanlar değişir.
 * Dönüş: {row, previous}; silmede row null, eklemede previous null.
 * events: duration_minutes ve remind_minutes, tasks: remind_minutes sanal alanlardır (-1/null = hatırlatma yok).
 * notes: append, içeriğin sonuna ekler.
 */
create or replace function public.api_manage_write(p_token text, p_table text, p_op text, p_id uuid default null, p_values jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.api_user(p_token, array['mcp']);
  v jsonb := coalesce(p_values, '{}');
  allowed text[];
  prev jsonb;
  res jsonb;
  cfg public.settings;
  tz text;
  sid uuid;
  b public.birthdays;
  x public.exams;
  e public.events;
  old_e public.events;
  t public.tasks;
  old_t public.tasks;
  lead int;
begin
  allowed := case p_table
    when 'birthdays' then array['name', 'month', 'day', 'year', 'note']
    when 'lessons' then array['schedule_id', 'day', 'start_time', 'end_time', 'title', 'room']
    when 'schedules' then array['name', 'color', 'is_primary']
    when 'exams' then array['title', 'kind', 'exam_date', 'start_time', 'end_time', 'room']
    when 'events' then array['title', 'description', 'location', 'project_id', 'starts_at', 'ends_at', 'duration_minutes', 'remind_minutes']
    when 'tasks' then array['title', 'description', 'location', 'project_id', 'status', 'priority', 'due_at', 'remind_minutes']
    when 'notes' then array['title', 'content', 'append', 'project_id', 'pinned']
    when 'holdings' then array['symbol', 'name', 'quantity', 'avg_cost', 'snapshot_value']
  end;
  if allowed is null or p_op is null or p_op not in ('insert', 'update', 'delete') then
    raise exception 'Geçersiz işlem.' using errcode = '22023';
  end if;
  if p_table = 'schedules' and p_op = 'delete' then
    raise exception 'Ders programının tamamı bu yoldan silinemez.' using errcode = '22023';
  end if;
  if jsonb_typeof(v) <> 'object' or exists (select 1 from jsonb_object_keys(v) k where k <> all(allowed)) then
    raise exception 'Bilinmeyen alan.' using errcode = '22023';
  end if;
  if (p_op = 'insert') <> (p_id is null) then
    raise exception 'Kimlik yalnızca güncelleme ve silmede verilir.' using errcode = '22023';
  end if;
  if v ->> 'project_id' is not null and not exists (
    select 1 from public.projects p where p.id = (v ->> 'project_id')::uuid and p.user_id = uid) then
    raise exception 'Proje bulunamadı.' using errcode = '22023';
  end if;
  if v ->> 'schedule_id' is not null and not exists (
    select 1 from public.schedules s where s.id = (v ->> 'schedule_id')::uuid and s.user_id = uid) then
    raise exception 'Ders programı bulunamadı.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text, 42));
  select * into cfg from public.settings s where s.user_id = uid;
  tz := coalesce(cfg.timezone, 'Europe/Istanbul');

  if p_op <> 'insert' then
    case p_table
      when 'birthdays' then select to_jsonb(r) into prev from public.birthdays r where r.id = p_id and r.user_id = uid for update;
      when 'lessons' then select to_jsonb(r) into prev from public.lessons r where r.id = p_id and r.user_id = uid for update;
      when 'schedules' then select to_jsonb(r) into prev from public.schedules r where r.id = p_id and r.user_id = uid for update;
      when 'exams' then select to_jsonb(r) into prev from public.exams r where r.id = p_id and r.user_id = uid for update;
      when 'events' then select to_jsonb(r) into prev from public.events r where r.id = p_id and r.user_id = uid for update;
      when 'tasks' then select to_jsonb(r) into prev from public.tasks r where r.id = p_id and r.user_id = uid for update;
      when 'notes' then select to_jsonb(r) into prev from public.notes r where r.id = p_id and r.user_id = uid for update;
      when 'holdings' then select to_jsonb(r) into prev from public.holdings r where r.id = p_id and r.user_id = uid for update;
    end case;
    if prev is null then raise exception 'Kayıt bulunamadı.' using errcode = 'P0002'; end if;
  end if;

  if p_op = 'delete' then
    case p_table
      when 'birthdays' then delete from public.birthdays r where r.id = p_id and r.user_id = uid;
      when 'lessons' then delete from public.lessons r where r.id = p_id and r.user_id = uid;
      when 'exams' then delete from public.exams r where r.id = p_id and r.user_id = uid;
      when 'events' then delete from public.events r where r.id = p_id and r.user_id = uid;
      when 'tasks' then delete from public.tasks r where r.id = p_id and r.user_id = uid;
      when 'notes' then delete from public.notes r where r.id = p_id and r.user_id = uid;
      when 'holdings' then delete from public.holdings r where r.id = p_id and r.user_id = uid;
    end case;
    return jsonb_build_object('row', null, 'previous', prev - 'user_id');
  end if;

  if p_table = 'birthdays' then
    b := jsonb_populate_record(null::public.birthdays, coalesce(prev, '{}') || v);
    if b.month is null or b.day is null or b.month not between 1 and 12 or b.day < 1
      or b.day > extract(day from make_date(coalesce(b.year::int, 2000), b.month, 1) + interval '1 month' - interval '1 day') then
      raise exception 'Bu gün ve ay gerçek bir tarih değil.' using errcode = '22023';
    end if;
    if p_op = 'insert' then
      insert into public.birthdays as r (user_id, name, month, day, year, note)
      values (uid, b.name, b.month, b.day, b.year, coalesce(b.note, ''))
      returning to_jsonb(r) into res;
    else
      update public.birthdays r set name = b.name, month = b.month, day = b.day, year = b.year, note = b.note
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'lessons' then
    if p_op = 'insert' then
      sid := (v ->> 'schedule_id')::uuid;
      if sid is null then
        select s.id into sid from public.schedules s where s.user_id = uid order by s.is_primary desc, s.created_at limit 1;
      end if;
      if sid is null then
        insert into public.schedules (user_id, name, is_primary) values (uid, 'Ders programı', true) returning id into sid;
      end if;
      insert into public.lessons as r (user_id, schedule_id, day, start_time, end_time, title, room)
      values (uid, sid, (v ->> 'day')::smallint, (v ->> 'start_time')::time, (v ->> 'end_time')::time, v ->> 'title', coalesce(v ->> 'room', ''))
      returning to_jsonb(r) into res;
    else
      update public.lessons r set
        schedule_id = case when v ? 'schedule_id' then (v ->> 'schedule_id')::uuid else r.schedule_id end,
        day = case when v ? 'day' then (v ->> 'day')::smallint else r.day end,
        start_time = case when v ? 'start_time' then (v ->> 'start_time')::time else r.start_time end,
        end_time = case when v ? 'end_time' then (v ->> 'end_time')::time else r.end_time end,
        title = case when v ? 'title' then v ->> 'title' else r.title end,
        room = case when v ? 'room' then v ->> 'room' else r.room end
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'schedules' then
    if (v ->> 'is_primary')::boolean then
      update public.schedules r set is_primary = false where r.user_id = uid and r.is_primary and r.id is distinct from p_id;
    end if;
    if p_op = 'insert' then
      insert into public.schedules as r (user_id, name, color, is_primary)
      values (uid, v ->> 'name', coalesce(v ->> 'color', '#A78BFA'), coalesce((v ->> 'is_primary')::boolean, false))
      returning to_jsonb(r) into res;
    else
      update public.schedules r set
        name = case when v ? 'name' then v ->> 'name' else r.name end,
        color = case when v ? 'color' then v ->> 'color' else r.color end,
        is_primary = case when v ? 'is_primary' then (v ->> 'is_primary')::boolean else r.is_primary end
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'exams' then
    x := jsonb_populate_record(null::public.exams, coalesce(prev, '{}') || v);
    if x.end_time <= x.start_time then
      raise exception 'Bitiş saati başlangıçtan sonra olmalı.' using errcode = '22023';
    end if;
    if p_op = 'insert' then
      insert into public.exams as r (user_id, title, kind, exam_date, start_time, end_time, room)
      values (uid, x.title, coalesce(x.kind, 'vize'), x.exam_date, x.start_time, x.end_time, coalesce(x.room, ''))
      returning to_jsonb(r) into res;
    else
      update public.exams r set title = x.title, kind = x.kind, exam_date = x.exam_date,
        start_time = x.start_time, end_time = x.end_time, room = x.room
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'events' then
    old_e := jsonb_populate_record(null::public.events, coalesce(prev, '{}'));
    e := jsonb_populate_record(null::public.events, coalesce(prev, '{}') || (v - 'duration_minutes' - 'remind_minutes'));
    if e.starts_at is null then raise exception 'Etkinlik için tarih ve saat gerekli.' using errcode = '22023'; end if;
    -- Bitiş verilmediyse süre korunur (yeni kayıtta ayarlardaki varsayılan süre)
    if v ? 'duration_minutes' then
      e.ends_at := e.starts_at + make_interval(mins => (v ->> 'duration_minutes')::int);
    elsif not v ? 'ends_at' then
      e.ends_at := e.starts_at + coalesce(old_e.ends_at - old_e.starts_at, make_interval(mins => coalesce(cfg.event_minutes, 60)));
    end if;
    if e.ends_at < e.starts_at then raise exception 'Bitiş başlangıçtan önce olamaz.' using errcode = '22023'; end if;
    if v ? 'remind_minutes' or p_op = 'insert' then
      lead := case when v ? 'remind_minutes' then (v ->> 'remind_minutes')::int else coalesce(cfg.event_remind_minutes, 30) end;
      e.remind_at := case when lead >= 0 then e.starts_at - make_interval(mins => lead) end;
      if e.remind_at < now() and e.starts_at > now() then e.remind_at := now(); end if;
    else
      e.remind_at := old_e.remind_at + (e.starts_at - old_e.starts_at);
    end if;
    if p_op = 'insert' then
      insert into public.events as r (user_id, project_id, title, description, location, starts_at, ends_at, remind_at)
      values (uid, e.project_id, e.title, coalesce(e.description, ''), coalesce(e.location, ''), e.starts_at, e.ends_at, e.remind_at)
      returning to_jsonb(r) into res;
    else
      update public.events r set project_id = e.project_id, title = e.title, description = e.description, location = e.location,
        starts_at = e.starts_at, ends_at = e.ends_at, remind_at = e.remind_at
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'tasks' then
    old_t := jsonb_populate_record(null::public.tasks, coalesce(prev, '{}'));
    t := jsonb_populate_record(null::public.tasks, coalesce(prev, '{}') || (v - 'remind_minutes'));
    t.status := coalesce(t.status, 'todo');
    if v ? 'status' or p_op = 'insert' then
      t.completed_at := case when t.status = 'done' then coalesce(old_t.completed_at, now()) end;
    end if;
    lead := coalesce(cfg.task_remind_minutes, 0);
    if v ? 'remind_minutes' then
      lead := (v ->> 'remind_minutes')::int;
      if lead >= 0 and t.due_at is null then
        raise exception 'Hatırlatma için görevin tarihi olmalı.' using errcode = '22023';
      end if;
      t.remind_at := case when lead >= 0 then t.due_at - make_interval(mins => lead) end;
    elsif v ? 'due_at' then
      if t.due_at is null then
        t.remind_at := null;
      -- Yeni görev ya da saatsizken (23:59) saat eklenen görev: hatırlatma yeni saate göre kurulur
      elsif (p_op = 'insert' or (old_t.due_at at time zone tz)::time = time '23:59')
        and (t.due_at at time zone tz)::time <> time '23:59' then
        t.remind_at := case when lead >= 0 or old_t.remind_at is not null then t.due_at - make_interval(mins => greatest(lead, 0)) end;
      else
        t.remind_at := old_t.remind_at + (t.due_at - old_t.due_at);
      end if;
    end if;
    if p_op = 'insert' then
      insert into public.tasks as r (user_id, project_id, title, description, location, status, priority, due_at, remind_at, completed_at)
      values (uid, t.project_id, t.title, coalesce(t.description, ''), coalesce(t.location, ''), t.status, coalesce(t.priority, 0),
        t.due_at, t.remind_at, t.completed_at)
      returning to_jsonb(r) into res;
    else
      update public.tasks r set project_id = t.project_id, title = t.title, description = t.description, location = t.location,
        status = t.status, priority = t.priority, due_at = t.due_at, remind_at = t.remind_at, completed_at = t.completed_at
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  elsif p_table = 'notes' then
    if p_op = 'insert' then
      insert into public.notes as r (user_id, project_id, title, content, pinned)
      values (uid, (v ->> 'project_id')::uuid, coalesce(v ->> 'title', ''), coalesce(v ->> 'content', v ->> 'append', ''),
        coalesce((v ->> 'pinned')::boolean, false))
      returning to_jsonb(r) into res;
    else
      update public.notes r set
        project_id = case when v ? 'project_id' then (v ->> 'project_id')::uuid else r.project_id end,
        title = case when v ? 'title' then v ->> 'title' else r.title end,
        content = case when v ? 'content' then v ->> 'content'
          when v ? 'append' then concat_ws(E'\n', nullif(r.content, ''), v ->> 'append') else r.content end,
        pinned = case when v ? 'pinned' then (v ->> 'pinned')::boolean else r.pinned end
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;

  else -- holdings: yalnızca kullanıcının kendi kaydı; alım satım yoktur
    if v ? 'symbol' and exists (
      select 1 from public.holdings h where h.user_id = uid and h.symbol = v ->> 'symbol' and h.id is distinct from p_id) then
      raise exception 'Bu sembol portföyde zaten var; mevcut kaydı güncelle.' using errcode = '23505';
    end if;
    if v ->> 'snapshot_value' is not null and coalesce(v ->> 'symbol', prev ->> 'symbol') not like 'FON.%' then
      raise exception 'fon_degeri yalnızca fon kayıtlarında kullanılır.' using errcode = '22023';
    end if;
    if p_op = 'insert' then
      insert into public.holdings as r (user_id, symbol, name, quantity, avg_cost, snapshot_value)
      values (uid, v ->> 'symbol', coalesce(v ->> 'name', ''), (v ->> 'quantity')::numeric, (v ->> 'avg_cost')::numeric,
        (v ->> 'snapshot_value')::numeric)
      returning to_jsonb(r) into res;
    else
      update public.holdings r set
        symbol = case when v ? 'symbol' then v ->> 'symbol' else r.symbol end,
        name = case when v ? 'name' then v ->> 'name' else r.name end,
        quantity = case when v ? 'quantity' then (v ->> 'quantity')::numeric else r.quantity end,
        avg_cost = case when v ? 'avg_cost' then (v ->> 'avg_cost')::numeric else r.avg_cost end,
        snapshot_value = case when v ? 'snapshot_value' then (v ->> 'snapshot_value')::numeric else r.snapshot_value end
      where r.id = p_id and r.user_id = uid returning to_jsonb(r) into res;
    end if;
  end if;

  return jsonb_build_object('row', res - 'user_id', 'previous', prev - 'user_id');
end $$;

-- anon çağrısı ancak geçerli bir MCP anahtarıyla sonuç verir (private.api_user denetler)
revoke execute on function public.api_manage_read(text) from public;
grant execute on function public.api_manage_read(text) to anon, authenticated;
revoke execute on function public.api_manage_write(text, text, text, uuid, jsonb) from public;
grant execute on function public.api_manage_write(text, text, text, uuid, jsonb) to anon, authenticated;
