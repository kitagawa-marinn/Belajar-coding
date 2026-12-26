-- Skema KodeKuy. Kunci jawaban ada di skema private dan tidak bisa dibaca dari browser.
create schema if not exists private;

create table public.camps (
  id text primary key,
  code text not null,
  name text not null,
  description text not null,
  sort int not null,
  is_available boolean not null default false
);

create table public.lessons (
  id text primary key,
  camp_id text not null references public.camps on delete cascade,
  title text not null,
  sort int not null,
  kind text not null default 'lesson' check (kind in ('lesson','exam'))
);
create index on public.lessons (camp_id);

create table public.questions (
  id text primary key,
  lesson_id text not null references public.lessons on delete cascade,
  sort int not null,
  type text not null check (type in ('choice','arrange')),
  prompt text not null,
  code text,
  options jsonb not null
);
create index on public.questions (lesson_id);

create table private.answer_keys (
  question_id text primary key references public.questions on delete cascade,
  answer text not null,
  explanation text not null
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  total_xp int not null default 0 check (total_xp >= 0),
  created_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));
create index profiles_xp_idx on public.profiles (total_xp desc, created_at);

create table public.question_progress (
  user_id uuid not null references auth.users on delete cascade,
  question_id text not null references public.questions on delete cascade,
  attempts int not null default 0,
  solved_at timestamptz,
  primary key (user_id, question_id)
);
create index on public.question_progress (question_id);

create table public.lesson_progress (
  user_id uuid not null references auth.users on delete cascade,
  lesson_id text not null references public.lessons on delete cascade,
  completed boolean not null default true,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index on public.lesson_progress (lesson_id);

create table public.certificates (
  user_id uuid not null references auth.users on delete cascade,
  camp_id text not null references public.camps on delete cascade,
  number text not null unique,
  full_name text not null,
  issued_at timestamptz not null default now(),
  primary key (user_id, camp_id)
);
create index on public.certificates (camp_id);

create table private.exam_attempts (
  user_id uuid not null references auth.users on delete cascade,
  camp_id text not null references public.camps on delete cascade,
  last_at timestamptz not null default now(),
  primary key (user_id, camp_id)
);

-- Hak akses tabel: tidak ada insert/update/delete dari browser, kecuali ganti username.
revoke all on public.camps, public.lessons, public.questions, public.profiles,
  public.question_progress, public.lesson_progress, public.certificates from anon, authenticated;
grant select on public.camps, public.lessons, public.questions to anon, authenticated;
grant select on public.profiles, public.question_progress, public.lesson_progress, public.certificates to authenticated;
grant update (username) on public.profiles to authenticated;

alter table public.camps enable row level security;
alter table public.lessons enable row level security;
alter table public.questions enable row level security;
alter table public.profiles enable row level security;
alter table public.question_progress enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.certificates enable row level security;
alter table private.answer_keys enable row level security;
alter table private.exam_attempts enable row level security;

create policy "materi publik" on public.camps for select to anon, authenticated using (true);
create policy "materi publik" on public.lessons for select to anon, authenticated using (true);
create policy "soal publik" on public.questions for select to anon, authenticated using (true);
create policy "profil sendiri" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "ubah profil sendiri" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "progres soal sendiri" on public.question_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "progres materi sendiri" on public.lesson_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "sertifikat sendiri" on public.certificates for select to authenticated using ((select auth.uid()) = user_id);

-- Profil dibuat otomatis saat daftar.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, nullif(new.raw_user_meta_data ->> 'username', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

create function private.username_available(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(p_name))
$$;

-- Untuk tamu: hanya memeriksa, tanpa XP. Soal ujian ditolak.
create function private.check_answer(p_question text, p_answer text)
returns table (correct boolean, explanation text)
language sql stable security definer set search_path = '' as $$
  select k.answer = p_answer, case when k.answer = p_answer then k.explanation end
  from private.answer_keys k
  join public.questions q on q.id = k.question_id
  join public.lessons l on l.id = q.lesson_id
  where k.question_id = p_question and l.kind = 'lesson'
$$;

-- XP hanya bisa bertambah lewat fungsi ini: 10 bila benar pada percobaan pertama, 5 bila setelah salah.
create function private.submit_answer(p_question text, p_answer text)
returns table (correct boolean, explanation text, xp_awarded int, total_xp int, lesson_completed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_key private.answer_keys;
  v_lesson text;
  v_prog public.question_progress;
  v_ok boolean;
  v_xp int := 0;
begin
  if v_uid is null then raise exception 'harus masuk'; end if;
  select q.lesson_id into v_lesson from public.questions q
    join public.lessons l on l.id = q.lesson_id
    where q.id = p_question and l.kind = 'lesson';
  if v_lesson is null then raise exception 'soal tidak ditemukan'; end if;
  select * into v_key from private.answer_keys where question_id = p_question;
  v_ok := coalesce(v_key.answer = p_answer, false);

  insert into public.question_progress (user_id, question_id) values (v_uid, p_question)
    on conflict do nothing;
  select * into v_prog from public.question_progress
    where user_id = v_uid and question_id = p_question for update;

  if v_prog.solved_at is null then
    if v_ok then
      v_xp := case when v_prog.attempts = 0 then 10 else 5 end;
      update public.question_progress set attempts = attempts + 1, solved_at = now()
        where user_id = v_uid and question_id = p_question;
      update public.profiles set total_xp = total_xp + v_xp where id = v_uid;
    else
      update public.question_progress set attempts = attempts + 1
        where user_id = v_uid and question_id = p_question;
    end if;
  end if;

  if not exists (
    select 1 from public.questions q where q.lesson_id = v_lesson and not exists (
      select 1 from public.question_progress p
      where p.user_id = v_uid and p.question_id = q.id and p.solved_at is not null)
  ) then
    insert into public.lesson_progress (user_id, lesson_id) values (v_uid, v_lesson) on conflict do nothing;
  end if;

  return query select v_ok, case when v_ok then v_key.explanation end, v_xp,
    (select pr.total_xp from public.profiles pr where pr.id = v_uid),
    exists (select 1 from public.lesson_progress lp where lp.user_id = v_uid and lp.lesson_id = v_lesson);
end $$;

-- Ujian akhir: dinilai sekaligus, lulus minimal 75, jeda 60 detik antar percobaan.
create function private.submit_exam(p_camp text, p_answers jsonb)
returns table (score int, passed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_exam text;
  v_score int;
  v_rows int;
begin
  if v_uid is null then raise exception 'harus masuk'; end if;
  select id into v_exam from public.lessons where camp_id = p_camp and kind = 'exam';
  if v_exam is null then raise exception 'ujian tidak ditemukan'; end if;
  if exists (
    select 1 from public.lessons l where l.camp_id = p_camp and l.kind = 'lesson' and not exists (
      select 1 from public.lesson_progress p where p.user_id = v_uid and p.lesson_id = l.id)
  ) then raise exception 'selesaikan semua materi dulu'; end if;

  insert into private.exam_attempts as a (user_id, camp_id) values (v_uid, p_camp)
    on conflict (user_id, camp_id) do update set last_at = now()
    where a.last_at < now() - interval '60 seconds';
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'tunggu 1 menit sebelum mencoba lagi'; end if;

  select (100 * count(*) filter (where k.answer = p_answers ->> q.id) / count(*))::int into v_score
    from public.questions q join private.answer_keys k on k.question_id = q.id
    where q.lesson_id = v_exam;

  if v_score >= 75 then
    insert into public.lesson_progress (user_id, lesson_id) values (v_uid, v_exam) on conflict do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      update public.profiles set total_xp = total_xp + 50 where id = v_uid;
    end if;
  end if;
  return query select v_score, v_score >= 75;
end $$;

create function private.claim_certificate(p_camp text, p_full_name text)
returns public.certificates
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := trim(p_full_name);
  v_row public.certificates;
begin
  if v_uid is null then raise exception 'harus masuk'; end if;
  if v_name is null or char_length(v_name) not between 3 and 60 then raise exception 'nama harus 3 sampai 60 karakter'; end if;
  if not exists (select 1 from public.lessons where camp_id = p_camp and kind = 'exam') or exists (
    select 1 from public.lessons l where l.camp_id = p_camp and not exists (
      select 1 from public.lesson_progress p where p.user_id = v_uid and p.lesson_id = l.id)
  ) then raise exception 'syarat sertifikat belum terpenuhi'; end if;

  insert into public.certificates (user_id, camp_id, number, full_name)
  values (v_uid, p_camp, 'KK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), v_name)
  on conflict (user_id, camp_id) do nothing;
  select * into v_row from public.certificates where user_id = v_uid and camp_id = p_camp;
  return v_row;
end $$;

-- Peringkat: hanya username dan XP, maksimal 50 baris.
create function private.leaderboard(p_limit int)
returns table (rank bigint, username text, total_xp int)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by p.total_xp desc, p.created_at), p.username, p.total_xp
  from public.profiles p
  where p.username is not null and p.total_xp > 0
  order by p.total_xp desc, p.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 50)
$$;

-- Pintu publik (security invoker) menuju fungsi di skema private.
create function public.username_available(p_name text) returns boolean
language sql stable set search_path = '' as $$ select private.username_available(p_name) $$;
create function public.check_answer(p_question text, p_answer text)
returns table (correct boolean, explanation text)
language sql stable set search_path = '' as $$ select * from private.check_answer(p_question, p_answer) $$;
create function public.submit_answer(p_question text, p_answer text)
returns table (correct boolean, explanation text, xp_awarded int, total_xp int, lesson_completed boolean)
language sql set search_path = '' as $$ select * from private.submit_answer(p_question, p_answer) $$;
create function public.submit_exam(p_camp text, p_answers jsonb)
returns table (score int, passed boolean)
language sql set search_path = '' as $$ select * from private.submit_exam(p_camp, p_answers) $$;
create function public.claim_certificate(p_camp text, p_full_name text) returns public.certificates
language sql set search_path = '' as $$ select private.claim_certificate(p_camp, p_full_name) $$;
create function public.leaderboard(p_limit int default 50)
returns table (rank bigint, username text, total_xp int)
language sql stable set search_path = '' as $$ select * from private.leaderboard(p_limit) $$;

grant usage on schema private to anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.username_available(text), public.check_answer(text,text),
  public.submit_answer(text,text), public.submit_exam(text,jsonb),
  public.claim_certificate(text,text), public.leaderboard(int) from public, anon, authenticated;

grant execute on function private.username_available(text), private.check_answer(text,text), private.leaderboard(int),
  public.username_available(text), public.check_answer(text,text), public.leaderboard(int) to anon, authenticated;
grant execute on function private.submit_answer(text,text), private.submit_exam(text,jsonb), private.claim_certificate(text,text),
  public.submit_answer(text,text), public.submit_exam(text,jsonb), public.claim_certificate(text,text) to authenticated;
