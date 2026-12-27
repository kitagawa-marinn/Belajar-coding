-- Admin: daftar admin ada di skema private, jadi tidak bisa dibaca atau diubah dari browser.
-- Jadikan akun sebagai admin dari SQL Editor (jangan simpan email di repo):
--   insert into private.admins (user_id) select id from auth.users where email = '<email>';
create table private.admins (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table private.admins enable row level security;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = auth.uid())
$$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'khusus admin' using errcode = '42501'; end if;
end $$;

-- Daftar pengguna untuk admin. Email sengaja tidak disertakan.
create function private.admin_users()
returns table (id uuid, username text, total_xp int, hearts int, streak int, last_active date,
  lessons_done bigint, certificates bigint, camps jsonb, is_admin boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select p.id, p.username, p.total_xp,
    least(5, p.hearts + floor(extract(epoch from now() - p.hearts_at) / 1800)::int),
    case when p.last_active >= private.today() - 1 then p.streak else 0 end,
    p.last_active,
    (select count(*) from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id
      where lp.user_id = p.id and l.kind = 'lesson'),
    (select count(*) from public.certificates c where c.user_id = p.id),
    coalesce((select jsonb_object_agg(t.camp_id, t.n) from (
      select l.camp_id, count(*) as n from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id
      where lp.user_id = p.id group by l.camp_id) t), '{}'::jsonb),
    exists (select 1 from private.admins a where a.user_id = p.id),
    p.created_at
  from public.profiles p
  order by p.total_xp desc, p.created_at
  limit 500;
end $$;

create function private.admin_reset_hearts(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.profiles set hearts = 5, hearts_at = now() where id = p_user;
  if not found then raise exception 'pengguna tidak ditemukan'; end if;
end $$;

-- XP total dan XP minggu ini jadi 0. Progres materi, streak, dan riwayat liga tetap.
create function private.admin_reset_xp(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.profiles set total_xp = 0 where id = p_user;
  if not found then raise exception 'pengguna tidak ditemukan'; end if;
  update public.weekly_xp set xp = 0, updated_at = now() where user_id = p_user and week = private.this_week();
end $$;

create function private.admin_questions(p_lesson text)
returns table (id text, sort int, type text, prompt text, code text, options jsonb, answer text, explanation text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select q.id, q.sort, q.type, q.prompt, q.code, q.options, k.answer, k.explanation
  from public.questions q left join private.answer_keys k on k.question_id = q.id
  where q.lesson_id = p_lesson order by q.sort, q.id;
end $$;

-- p_answer: larik potongan jawaban berurutan (pilihan ganda: satu isi).
create function private.admin_save_question(p_id text, p_lesson text, p_type text, p_prompt text, p_code text,
  p_options jsonb, p_answer jsonb, p_explanation text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_id;
  v_options jsonb;
  v_old jsonb;
  v_answer text;
begin
  perform private.require_admin();
  if not exists (select 1 from public.lessons where id = p_lesson) then raise exception 'materi tidak ditemukan'; end if;
  if p_type is null or p_type not in ('choice','arrange') then raise exception 'jenis soal tidak dikenal'; end if;
  if coalesce(char_length(trim(p_prompt)), 0) not between 1 and 500 then raise exception 'pertanyaan harus 1 sampai 500 karakter'; end if;
  if char_length(coalesce(p_code, '')) > 2000 or char_length(coalesce(p_explanation, '')) > 1000 then raise exception 'teks terlalu panjang'; end if;
  if jsonb_typeof(p_options) is distinct from 'array' or jsonb_typeof(p_answer) is distinct from 'array' then
    raise exception 'pilihan jawaban tidak valid';
  end if;
  if jsonb_array_length(p_options) not between 2 and 10
    or exists (select 1 from jsonb_array_elements(p_options) e where jsonb_typeof(e) <> 'string'
      or char_length(trim(e #>> '{}')) not between 1 and 200) then
    raise exception 'isi 2 sampai 10 pilihan, masing-masing maksimal 200 karakter';
  end if;
  if (select count(distinct o) from jsonb_array_elements_text(p_options) o) <> jsonb_array_length(p_options) then
    raise exception 'pilihan tidak boleh kembar';
  end if;
  if jsonb_array_length(p_answer) < 1 or (p_type = 'choice' and jsonb_array_length(p_answer) <> 1)
    or exists (select 1 from jsonb_array_elements_text(p_answer) a
      where not exists (select 1 from jsonb_array_elements_text(p_options) o where o = a))
    or (select count(distinct a) from jsonb_array_elements_text(p_answer) a) <> jsonb_array_length(p_answer) then
    raise exception 'jawaban harus berasal dari pilihan';
  end if;
  select string_agg(a.value, ' ' order by a.ordinality) into v_answer
    from jsonb_array_elements_text(p_answer) with ordinality a;

  if v_id is null then
    v_id := p_lesson || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  else
    select options into v_old from public.questions where id = v_id and lesson_id = p_lesson for update;
    if not found then raise exception 'soal tidak ditemukan'; end if;
  end if;
  -- Urutan diacak supaya jawaban benar tidak selalu di posisi yang sama. Kalau isinya tetap, urutan lama dipakai.
  if v_old is not null and v_old @> p_options and p_options @> v_old then v_options := v_old;
  else select jsonb_agg(o order by md5(v_id || o)) into v_options from jsonb_array_elements_text(p_options) o;
  end if;

  insert into public.questions as q (id, lesson_id, sort, type, prompt, code, options)
  values (v_id, p_lesson, (select coalesce(max(sort), 0) + 1 from public.questions where lesson_id = p_lesson),
    p_type, trim(p_prompt), nullif(p_code, ''), v_options)
  on conflict (id) do update set type = excluded.type, prompt = excluded.prompt, code = excluded.code, options = excluded.options;
  insert into private.answer_keys (question_id, answer, explanation) values (v_id, v_answer, trim(coalesce(p_explanation, '')))
  on conflict (question_id) do update set answer = excluded.answer, explanation = excluded.explanation;
  return v_id;
end $$;

create function private.admin_delete_question(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_lesson text;
  v_kind text;
begin
  perform private.require_admin();
  select q.lesson_id, l.kind into v_lesson, v_kind from public.questions q join public.lessons l on l.id = q.lesson_id where q.id = p_id;
  if v_lesson is null then raise exception 'soal tidak ditemukan'; end if;
  if v_kind = 'exam' and (select count(*) from public.questions where lesson_id = v_lesson) <= 1 then
    raise exception 'ujian harus punya minimal satu soal';
  end if;
  delete from public.questions where id = p_id;
end $$;

-- Materi baru diletakkan sebelum ujian. Materi tanpa soal disembunyikan dari pelajar.
create function private.admin_save_lesson(p_id text, p_camp text, p_title text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_id;
  v_title text := trim(p_title);
  v_sort int;
begin
  perform private.require_admin();
  if coalesce(char_length(v_title), 0) not between 3 and 80 then raise exception 'judul harus 3 sampai 80 karakter'; end if;
  if v_id is not null then
    update public.lessons set title = v_title where id = v_id;
    if not found then raise exception 'materi tidak ditemukan'; end if;
    return v_id;
  end if;
  perform 1 from public.camps where id = p_camp for update;
  if not found then raise exception 'camp tidak ditemukan'; end if;
  v_id := p_camp || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  select coalesce(max(sort), 0) + 1 into v_sort from public.lessons where camp_id = p_camp and kind = 'lesson';
  update public.lessons set sort = v_sort + 1 where camp_id = p_camp and kind = 'exam' and sort <= v_sort;
  insert into public.lessons (id, camp_id, title, sort, kind) values (v_id, p_camp, v_title, v_sort, 'lesson');
  return v_id;
end $$;

create function private.admin_delete_lesson(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.lessons;
begin
  perform private.require_admin();
  select * into v_row from public.lessons where id = p_id;
  if not found then raise exception 'materi tidak ditemukan'; end if;
  if v_row.kind = 'exam' then raise exception 'ujian tidak bisa dihapus'; end if;
  if not exists (select 1 from public.lessons l join public.questions q on q.lesson_id = l.id
    where l.camp_id = v_row.camp_id and l.kind = 'lesson' and l.id <> p_id) then
    raise exception 'camp harus punya minimal satu materi berisi soal';
  end if;
  delete from public.lessons where id = p_id;
end $$;

-- Materi kosong tidak boleh menghalangi ujian dan sertifikat.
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
    select 1 from public.lessons l where l.camp_id = p_camp and l.kind = 'lesson'
      and exists (select 1 from public.questions q where q.lesson_id = l.id)
      and not exists (select 1 from public.lesson_progress p where p.user_id = v_uid and p.lesson_id = l.id)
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

create or replace function private.claim_certificate(p_camp text, p_full_name text)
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
    select 1 from public.lessons l where l.camp_id = p_camp
      and exists (select 1 from public.questions q where q.lesson_id = l.id)
      and not exists (select 1 from public.lesson_progress p where p.user_id = v_uid and p.lesson_id = l.id)
  ) then raise exception 'syarat sertifikat belum terpenuhi'; end if;

  insert into public.certificates (user_id, camp_id, number, full_name)
  values (v_uid, p_camp, 'KK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), v_name)
  on conflict (user_id, camp_id) do nothing;
  select * into v_row from public.certificates where user_id = v_uid and camp_id = p_camp;
  return v_row;
end $$;

-- Pintu publik (security invoker). Tiap fungsi private memeriksa admin sendiri.
create function public.is_admin() returns boolean
language sql stable set search_path = '' as $$ select private.is_admin() $$;
create function public.admin_users()
returns table (id uuid, username text, total_xp int, hearts int, streak int, last_active date,
  lessons_done bigint, certificates bigint, camps jsonb, is_admin boolean, created_at timestamptz)
language sql stable set search_path = '' as $$ select * from private.admin_users() $$;
create function public.admin_reset_hearts(p_user uuid) returns void
language sql set search_path = '' as $$ select private.admin_reset_hearts(p_user) $$;
create function public.admin_reset_xp(p_user uuid) returns void
language sql set search_path = '' as $$ select private.admin_reset_xp(p_user) $$;
create function public.admin_questions(p_lesson text)
returns table (id text, sort int, type text, prompt text, code text, options jsonb, answer text, explanation text)
language sql stable set search_path = '' as $$ select * from private.admin_questions(p_lesson) $$;
create function public.admin_save_question(p_id text, p_lesson text, p_type text, p_prompt text, p_code text,
  p_options jsonb, p_answer jsonb, p_explanation text) returns text
language sql set search_path = '' as $$
  select private.admin_save_question(p_id, p_lesson, p_type, p_prompt, p_code, p_options, p_answer, p_explanation) $$;
create function public.admin_delete_question(p_id text) returns void
language sql set search_path = '' as $$ select private.admin_delete_question(p_id) $$;
create function public.admin_save_lesson(p_id text, p_camp text, p_title text) returns text
language sql set search_path = '' as $$ select private.admin_save_lesson(p_id, p_camp, p_title) $$;
create function public.admin_delete_lesson(p_id text) returns void
language sql set search_path = '' as $$ select private.admin_delete_lesson(p_id) $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and (p.proname like 'admin\_%' or p.proname in ('is_admin','require_admin'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    if f::text !~ 'require_admin' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
