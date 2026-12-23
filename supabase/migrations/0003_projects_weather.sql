-- Projeler: özel logo + elle sıralama. Ayarlar: sabah hava durumu bildirimi.
alter table public.projects
  add column if not exists logo text
    check (logo is null or (logo ~ '^data:image/(png|webp|jpeg);base64,' and char_length(logo) <= 80000)),
  add column if not exists sort_order int not null default 0;

-- Mevcut projeleri ada göre sırala (sonradan kullanıcı sürükleyerek değiştirir)
update public.projects p set sort_order = o.rn
from (select id, row_number() over (partition by user_id order by name) as rn from public.projects) o
where o.id = p.id and p.sort_order = 0;

alter table public.settings
  add column if not exists notify_weather boolean not null default true,
  add column if not exists weather_hour smallint not null default 6 check (weather_hour between 0 and 23);
