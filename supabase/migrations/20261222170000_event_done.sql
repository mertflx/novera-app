-- Etkinlikler tamamlandı olarak işaretlenebilir (bildirimdeki düğme ve ajanda). Tamamlanan etkinlik için bildirim gitmez.
alter table public.events add column completed_at timestamptz;

-- Tarihi değişen ya da tekrar ederek ileri taşınan (roll_events) etkinlik yeniden açılır
create function private.reopen_moved_event()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.starts_at <> old.starts_at and new.completed_at is not distinct from old.completed_at then
    new.completed_at := null;
  end if;
  return new;
end $$;
create trigger events_reopen before update of starts_at on public.events
  for each row execute function private.reopen_moved_event();

-- Uzun işlevler yeniden yazılmaz, ilgili satırları değiştirilir; beklenen satır bulunamazsa geçiş durur.
-- Etkinlik etiketine başlangıç anı eklenir: eski bir bildirimin düğmesi, tekrarlayan etkinliğin sonraki tarihini işaretleyemez.
create function pg_temp.patch(p_fn regprocedure, variadic p_edits text[])
returns void language plpgsql as $$
declare
  def text := pg_get_functiondef(p_fn);
begin
  for i in 1 .. array_length(p_edits, 1) by 2 loop
    if (length(def) - length(replace(def, p_edits[i], ''))) <> length(p_edits[i]) then
      raise exception '% içinde tam bir kez bulunmalı: %', p_fn, p_edits[i];
    end if;
    def := replace(def, p_edits[i], p_edits[i + 1]);
  end loop;
  execute def;
end $$;

select pg_temp.patch('public.collect_smart_notifications(timestamptz)',
  'join public.events e on e.user_id = u.user_id',
  'join public.events e on e.user_id = u.user_id and e.completed_at is null',
  $q$'/ajanda', 'event:' || e.id, e.title$q$,
  $q$'/ajanda', 'event:' || e.id || ':' || extract(epoch from e.starts_at)::bigint, e.title$q$,
  $q$'event:' || e.id || ':eve'$q$,
  $q$'event:' || e.id || ':eve:' || extract(epoch from e.starts_at)::bigint$q$,
  $q$interval '30 minutes' and e.ends_at > p_now$q$,
  $q$interval '30 minutes' and e.ends_at > p_now and e.completed_at is null$q$,
  $q$where u.notify_tasks and e.starts_at > p_now$q$,
  $q$where u.notify_tasks and e.completed_at is null and e.starts_at > p_now$q$);

select pg_temp.patch('private.notify_if_due()',
  $q$and e.ends_at > now()$q$, $q$and e.ends_at > now() and e.completed_at is null$q$);

select pg_temp.patch('public.api_feed(text)', 'e.recurrence, e.created_at', 'e.recurrence, e.completed_at, e.created_at');
