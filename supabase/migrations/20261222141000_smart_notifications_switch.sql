-- Canlı toplayıcı yeni işleve geçer; imza aynı olduğu için edge function yeniden yayınlanmaz.
create or replace function public.collect_due_notifications()
returns table (user_id uuid, title text, body text, url text, tag text)
language sql security definer set search_path = '' as $$
  select * from public.collect_smart_notifications(now());
$$;

drop function public.collect_task_notifications();
drop function public.collect_event_notifications();

revoke execute on function public.collect_due_notifications() from public, anon, authenticated;
grant execute on function public.collect_due_notifications() to service_role;
