-- Otomatik kategoriler: projesi belli olmayan kayıt, gerekirse kategorisiyle birlikte oluşturulur (src/lib/capture/categories.ts).
-- Üç işlev smart_capture'daki hâlinin aynısıdır; yalnızca lessons, category ve projects geri alma eklendi.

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
    'lessons', coalesce((select jsonb_agg(distinct l.title) from public.lessons l where l.user_id = uid), '[]'),
    'tasks', coalesce((select jsonb_agg(x) from (
      select t.id, t.title, t.due_at, t.remind_at from public.tasks t
      where t.user_id = uid and t.status <> 'done' order by t.due_at nulls last, t.created_at desc limit 300) x), '[]'),
    'events', coalesce((select jsonb_agg(x) from (
      select e.id, e.title, e.starts_at, e.ends_at, e.remind_at from public.events e
      where e.user_id = uid and e.ends_at > now() - interval '2 hours' order by e.starts_at limit 200) x), '[]')
  );
end $$;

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
  cat jsonb;
  new_pid uuid;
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
      -- Otomatik kategori: aynı adlı proje varsa o kullanılır, yoksa oluşturulur (yukarıdaki kilit çift oluşmayı önler)
      new_pid := null;
      cat := v -> 'category';
      if pid is null and jsonb_typeof(cat) = 'object' then
        select p.id into pid from public.projects p where p.user_id = uid and lower(p.name) = lower(cat ->> 'name') order by p.created_at limit 1;
        if pid is null then
          insert into public.projects (user_id, name, color, sort_order, keywords)
          values (uid, cat ->> 'name', cat ->> 'color',
            (select coalesce(max(p.sort_order), 0) + 1 from public.projects p where p.user_id = uid),
            array(select jsonb_array_elements_text(coalesce(cat -> 'keywords', '[]'))))
          returning id into new_pid;
          pid := new_pid;
        end if;
      end if;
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
      if new_pid is not null then undo_ops := undo_ops || jsonb_build_object('op', 'delete', 'table', 'projects', 'id', new_pid); end if;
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
  -- Kategori en son: onu paylaşan bütün kayıtlar önce silinmiş olmalı
  for o in select x.value from jsonb_array_elements(ops) with ordinality x order by x.value ->> 'table' = 'projects', x.ordinality loop
    v := o -> 'values';
    if o ->> 'op' = 'delete' then
      if o ->> 'table' = 'tasks' then delete from public.tasks where id = (o ->> 'id')::uuid and user_id = uid;
      elsif o ->> 'table' = 'events' then delete from public.events where id = (o ->> 'id')::uuid and user_id = uid;
      elsif o ->> 'table' = 'projects' then
        -- Kayıtla birlikte doğan kategori, başka kayıt kullanmıyorsa kaldırılır
        delete from public.projects p where p.id = (o ->> 'id')::uuid and p.user_id = uid
          and not exists (select 1 from public.tasks x where x.project_id = p.id)
          and not exists (select 1 from public.events x where x.project_id = p.id)
          and not exists (select 1 from public.notes x where x.project_id = p.id);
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
