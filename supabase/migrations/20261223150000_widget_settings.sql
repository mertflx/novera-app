-- iPhone widget'ının kendi görünümü ve dokununca Novera'yı nasıl açacağı.
-- widget_theme 'auto': uygulamanın temasını izler. widget_open: ana ekran uygulaması için iki adres biçimi ya da tarayıcı.
alter table public.settings
  add column widget_theme text not null default 'dark' check (widget_theme in ('auto', 'light', 'dark', 'black', 'blue', 'violet', 'green')),
  add column widget_open text not null default 'app' check (widget_open in ('app', 'app_alt', 'browser'));
grant update (widget_theme, widget_open) on public.settings to authenticated;

create or replace function public.api_widget(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['feed']);
begin
  return jsonb_build_object(
    'theme', (select s.theme from public.settings s where s.user_id = uid),
    'widget_theme', (select s.widget_theme from public.settings s where s.user_id = uid),
    'widget_open', (select s.widget_open from public.settings s where s.user_id = uid),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'logo', p.logo) order by p.sort_order)
      from public.projects p where p.user_id = uid), '[]')
  );
end $$;
