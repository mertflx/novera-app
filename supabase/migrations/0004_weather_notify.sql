-- Sabah hava durumu bildirimi: kullanıcının yerel saati weather_hour'a geldiğinde (en fazla 3 saat
-- gecikmeyle) bir kez bildirilecek kullanıcıları döndürür. Metni edge function üretir.
create or replace function public.collect_weather_due()
returns table (user_id uuid, city_name text, latitude double precision, longitude double precision, timezone text)
language sql security definer set search_path = '' as $$
  with cand as (
    select s.user_id, s.city_name, s.latitude, s.longitude, s.timezone,
           to_char(now() at time zone s.timezone, 'YYYY-MM-DD') as slot
    from public.settings s
    where s.notify_weather
      and s.latitude is not null and s.longitude is not null
      -- Yerel saat, hedef saatten itibaren 3 saatlik pencerede (gece yarısını aşmaz)
      and extract(hour from now() at time zone s.timezone) >= s.weather_hour
      and extract(hour from now() at time zone s.timezone) < s.weather_hour + 3
      and exists (select 1 from public.push_subscriptions p where p.user_id = s.user_id)
  ),
  fresh as (
    insert into public.notification_log (user_id, kind, ref_id, slot)
    select c.user_id, 'weather', c.user_id, c.slot from cand c
    on conflict (kind, ref_id, slot) do nothing
    returning ref_id, slot
  )
  select c.user_id, c.city_name, c.latitude, c.longitude, c.timezone
  from cand c join fresh f on f.ref_id = c.user_id and f.slot = c.slot;
$$;

revoke execute on function public.collect_weather_due() from public, anon, authenticated;
grant execute on function public.collect_weather_due() to service_role;
