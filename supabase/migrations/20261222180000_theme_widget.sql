-- Tema seçimi hesaba bağlanır (null = henüz seçilmedi): cihazlar ve iPhone widget'ı aynı temayı kullanır.
alter table public.settings add column theme text check (theme in ('light', 'dark', 'system'));
grant update (theme) on public.settings to authenticated;

/* Widget'ın görünüm bilgisi: tema ve proje logoları. Takvim, MCP ve televizyon bu yükü taşımasın diye api_feed'den ayrı. */
create function public.api_widget(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.api_user(p_token, array['feed']);
begin
  return jsonb_build_object(
    'theme', (select s.theme from public.settings s where s.user_id = uid),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'logo', p.logo) order by p.sort_order)
      from public.projects p where p.user_id = uid), '[]')
  );
end $$;
revoke execute on function public.api_widget(text) from public;
grant execute on function public.api_widget(text) to anon, authenticated;
