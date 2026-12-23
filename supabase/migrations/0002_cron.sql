-- Zamanlayıcı: 5 dakikada bir notify edge function'ı çağırır.
-- Uygulamadan önce aşağıdaki iki PROJE_REF değerini kendi Supabase proje kimliğinle değiştir.
-- cron_secret veritabanında üretilir ve hiçbir yere yazılmaz/kopyalanmaz.
create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into private.secrets (key, value) values
  ('cron_secret', encode(extensions.gen_random_bytes(32), 'hex')),
  ('vapid_subject', 'https://PROJE_REF.supabase.co')
on conflict (key) do nothing;

create or replace function private.call_notify()
returns void language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://PROJE_REF.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from private.secrets where key = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$$;

select cron.schedule('novera-notify', '*/5 * * * *', 'select private.call_notify()');
select cron.schedule('novera-prune-log', '17 3 * * *', 'select private.prune_notification_log()');
