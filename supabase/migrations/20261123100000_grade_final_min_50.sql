-- Final barajı varsayılanı 50; eski varsayılan 40'ta kalan kayıtlar da 50'ye çekilir.
alter table public.settings alter column grade_final_min set default 50;
update public.settings set grade_final_min = 50 where grade_final_min = 40;
