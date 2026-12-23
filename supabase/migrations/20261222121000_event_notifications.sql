-- notify işlevi tek toplayıcı çağırır; görev/ders/doğum günü ile etkinlik hatırlatmaları burada birleşir.
alter function public.collect_due_notifications() rename to collect_task_notifications;

create function public.collect_due_notifications()
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  select * from public.collect_task_notifications()
  union all
  select * from public.collect_event_notifications();
$$;
revoke execute on function public.collect_due_notifications() from public, anon, authenticated;
grant execute on function public.collect_due_notifications() to service_role;
