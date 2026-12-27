-- Nyawa: maksimal 5, berkurang 1 tiap jawaban salah pada soal yang belum selesai, pulih 1 tiap 30 menit.
-- Streak: hari berturut-turut (WIB) dengan minimal satu jawaban benar.
-- Liga: 1 Perunggu, 2 Perak, 3 Emas, 4 Berlian. Naik bila 3 besar dan minimal 50 XP dalam seminggu,
-- turun satu tingkat untuk tiap minggu penuh tanpa XP.
alter table public.profiles
  add column hearts int not null default 5 check (hearts between 0 and 5),
  add column hearts_at timestamptz not null default now(),
  add column streak int not null default 0,
  add column best_streak int not null default 0,
  add column last_active date;

create table public.weekly_xp (
  user_id uuid not null references auth.users on delete cascade,
  week date not null,
  league int not null check (league between 1 and 4),
  xp int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, week)
);
create index on public.weekly_xp (week, league, xp desc);
revoke all on public.weekly_xp from anon, authenticated;
grant select on public.weekly_xp to authenticated;
alter table public.weekly_xp enable row level security;
create policy "xp mingguan sendiri" on public.weekly_xp for select to authenticated using ((select auth.uid()) = user_id);

create function private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Jakarta')::date $$;

create function private.this_week() returns date
language sql stable set search_path = '' as $$ select date_trunc('week', now() at time zone 'Asia/Jakarta')::date $$;

create function private.league_for(p_uid uuid, p_week date) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last public.weekly_xp;
  v_above int;
  v_league int;
begin
  select * into v_last from public.weekly_xp where user_id = p_uid and week < p_week order by week desc limit 1;
  if not found then return 1; end if;
  select count(*) into v_above from public.weekly_xp w
    where w.week = v_last.week and w.league = v_last.league
      and (w.xp > v_last.xp or (w.xp = v_last.xp and w.updated_at < v_last.updated_at));
  v_league := v_last.league;
  if v_above < 3 and v_last.xp >= 50 then v_league := least(4, v_league + 1); end if;
  return greatest(1, v_league - ((p_week - v_last.week) / 7 - 1));
end $$;

-- Dipanggil hanya dari fungsi server: catat streak, total XP, dan XP mingguan.
create function private.record_activity(p_uid uuid, p_xp int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.today();
  v_week date := private.this_week();
begin
  update public.profiles p set
    streak = case when p.last_active = v_today then p.streak when p.last_active = v_today - 1 then p.streak + 1 else 1 end,
    best_streak = greatest(p.best_streak,
      case when p.last_active = v_today then p.streak when p.last_active = v_today - 1 then p.streak + 1 else 1 end),
    last_active = v_today,
    total_xp = p.total_xp + p_xp
  where p.id = p_uid;
  if p_xp > 0 then
    insert into public.weekly_xp as w (user_id, week, league, xp)
    values (p_uid, v_week, private.league_for(p_uid, v_week), p_xp)
    on conflict (user_id, week) do update set xp = w.xp + excluded.xp, updated_at = now();
  end if;
end $$;

create or replace function private.submit_answer(p_question text, p_answer text)
returns table (correct boolean, explanation text, xp_awarded int, total_xp int, lesson_completed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_key private.answer_keys;
  v_lesson text;
  v_prog public.question_progress;
  v_me public.profiles;
  v_step int;
  v_hearts int;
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

  -- Kunci baris profil supaya dua permintaan bersamaan tidak menghitung nyawa dua kali.
  select * into v_me from public.profiles where id = v_uid for update;
  if not found then raise exception 'profil tidak ditemukan'; end if;
  v_step := floor(extract(epoch from now() - v_me.hearts_at) / 1800)::int;
  v_hearts := least(5, v_me.hearts + v_step);

  insert into public.question_progress (user_id, question_id) values (v_uid, p_question)
    on conflict do nothing;
  select * into v_prog from public.question_progress
    where user_id = v_uid and question_id = p_question for update;

  if v_prog.solved_at is null then
    if v_hearts = 0 then raise exception 'nyawa habis'; end if;
    if v_ok then
      v_xp := case when v_prog.attempts = 0 then 10 else 5 end;
      update public.question_progress set attempts = attempts + 1, solved_at = now()
        where user_id = v_uid and question_id = p_question;
    else
      update public.question_progress set attempts = attempts + 1
        where user_id = v_uid and question_id = p_question;
      update public.profiles set
        hearts = v_hearts - 1,
        hearts_at = case when v_hearts = 5 then now() else v_me.hearts_at + v_step * interval '30 minutes' end
        where id = v_uid;
    end if;
  end if;

  if v_ok then perform private.record_activity(v_uid, v_xp); end if;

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

create or replace function private.submit_exam(p_camp text, p_answers jsonb)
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
    perform private.record_activity(v_uid, case when v_rows = 1 then 50 else 0 end);
  end if;
  return query select v_score, v_score >= 75;
end $$;

create function private.my_stats()
returns table (hearts int, next_heart_at timestamptz, streak int, best_streak int, done_today boolean, league int, weekly_xp int)
language sql stable security definer set search_path = '' as $$
  select h.hearts,
    case when h.hearts < 5 then p.hearts_at + (h.step + 1) * interval '30 minutes' end,
    case when p.last_active >= private.today() - 1 then p.streak else 0 end,
    p.best_streak,
    coalesce(p.last_active = private.today(), false),
    coalesce(w.league, private.league_for(p.id, private.this_week())),
    coalesce(w.xp, 0)
  from public.profiles p
  cross join lateral (
    select s.step, least(5, p.hearts + s.step) as hearts
    from (select floor(extract(epoch from now() - p.hearts_at) / 1800)::int as step) s
  ) h
  left join public.weekly_xp w on w.user_id = p.id and w.week = private.this_week()
  where p.id = auth.uid()
$$;

create function private.league_board()
returns table (rank bigint, username text, xp int)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by w.xp desc, w.updated_at), p.username, w.xp
  from public.weekly_xp w join public.profiles p on p.id = w.user_id
  where auth.uid() is not null and p.username is not null and w.week = private.this_week()
    and w.league = (select s.league from private.my_stats() s)
  order by w.xp desc, w.updated_at
  limit 30
$$;

create function public.my_stats()
returns table (hearts int, next_heart_at timestamptz, streak int, best_streak int, done_today boolean, league int, weekly_xp int)
language sql stable set search_path = '' as $$ select * from private.my_stats() $$;
create function public.league_board()
returns table (rank bigint, username text, xp int)
language sql stable set search_path = '' as $$ select * from private.league_board() $$;

revoke execute on function private.today(), private.this_week(), private.league_for(uuid, date),
  private.record_activity(uuid, int), private.my_stats(), private.league_board(),
  public.my_stats(), public.league_board() from public, anon, authenticated;
grant execute on function private.my_stats(), private.league_board(), public.my_stats(), public.league_board() to authenticated;
