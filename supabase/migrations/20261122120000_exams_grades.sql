-- Sınav takvimi ve final notu hesaplayıcısı.
-- exams: tek tek sınavlar (vize/final/bütünleme…), takvimde gün gün gösterilir.
-- grade_courses: final hesaplayıcısındaki dersler ve vize notları.
-- settings: sınav menüsünü aç/kapa ve hesaplayıcının genel değerleri.

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  kind text not null default 'vize' check (kind in ('vize', 'final', 'butunleme', 'quiz', 'diger')),
  exam_date date not null,
  start_time time,
  end_time time,
  room text not null default '' check (char_length(room) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists exams_user_date_idx on public.exams (user_id, exam_date);

create table if not exists public.grade_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  midterm numeric(5, 2) check (midterm between 0 and 100),
  midterm_weight smallint not null default 40 check (midterm_weight between 0 and 40),
  created_at timestamptz not null default now()
);
create index if not exists grade_courses_user_idx on public.grade_courses (user_id);

alter table public.exams enable row level security;
alter table public.grade_courses enable row level security;
drop policy if exists "owner" on public.exams;
create policy "owner" on public.exams for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "owner" on public.grade_courses;
create policy "owner" on public.grade_courses for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.exams, public.grade_courses;

alter table public.settings
  add column if not exists show_exams boolean not null default true,
  add column if not exists grade_final_min smallint not null default 40 check (grade_final_min between 0 and 100),
  add column if not exists grade_target smallint not null default 50 check (grade_target between 1 and 100);
-- settings sütun bazında güncelleme izniyle korunuyor; yeni sütunları da aç
grant update (show_exams, grade_final_min, grade_target) on public.settings to authenticated;
grant select, insert, update, delete on public.exams, public.grade_courses to authenticated;
