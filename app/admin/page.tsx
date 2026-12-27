"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";
import { supabase, type Lesson } from "@/lib/supabase";

type User = {
  id: string; username: string | null; total_xp: number; hearts: number; streak: number; last_active: string | null;
  lessons_done: number; certificates: number; camps: Record<string, number>; is_admin: boolean;
};
type AdminQuestion = { id: string; type: "choice" | "arrange"; prompt: string; code: string | null; options: string[]; answer: string; explanation: string | null };

// Pesan aturan dari server sudah berbahasa Indonesia. Galat lain diganti pesan umum.
function friendly(error: { code?: string; message: string }) {
  return error.code === "P0001" || error.message === "khusus admin" ? error.message : "Belum berhasil. Periksa koneksi lalu coba lagi.";
}

function Users() {
  const { lessons } = useStore();
  const [users, setUsers] = useState<User[] | null>(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_users");
    if (error) return setMessage(friendly(error));
    setUsers(data as User[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function reset(user: User, kind: "hearts" | "xp") {
    const name = user.username ?? "tanpa username";
    if (!window.confirm(kind === "hearts"
      ? `Isi penuh nyawa ${name}?`
      : `Jadikan XP ${name} 0? Progres materi tetap, dan soal yang sudah benar tidak memberi XP lagi. Tindakan ini tidak bisa dibatalkan.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc(kind === "hearts" ? "admin_reset_hearts" : "admin_reset_xp", { p_user: user.id });
    setBusy(false);
    setMessage(error ? friendly(error) : kind === "hearts" ? `Nyawa ${name} sudah penuh.` : `XP ${name} sudah direset.`);
    await load();
  }

  const shown = users?.filter((u) => (u.username ?? "").toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <p className="feedback" role="status">{message}</p>
      <label htmlFor="cari-pengguna">Cari username</label>
      <input id="cari-pengguna" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {!users && !message && <p role="status">Memuat pengguna…</p>}
      {shown && <p className="muted">{shown.length} pengguna</p>}
      {shown?.map((u) => {
        const perCamp = Object.entries(u.camps);
        return (
          <article key={u.id} className="card admin-row">
            <h2>{u.username ?? "Tanpa username"}{u.is_admin && <span className="tag">admin</span>}</h2>
            <p className="muted">
              {u.total_xp} XP · {u.hearts}/5 nyawa · streak {u.streak} hari · {u.lessons_done} materi · {u.certificates} sertifikat
              {" · "}{u.last_active ? `terakhir latihan ${u.last_active}` : "belum pernah latihan"}
            </p>
            {perCamp.length > 0 && (
              <details>
                <summary>Progres per camp</summary>
                {perCamp.map(([camp, count]) => {
                  const total = lessons.filter((l) => l.camp_id === camp).length;
                  return (
                    <p key={camp} className="camp-progress">
                      <span>{camp}: {count}/{total} bagian</span>
                      <progress value={count} max={total || 1} aria-label={`Progres ${camp}`} />
                    </p>
                  );
                })}
              </details>
            )}
            <div className="actions">
              <button type="button" className="btn small" disabled={busy || u.hearts === 5} onClick={() => void reset(u, "hearts")}>Isi nyawa</button>
              <button type="button" className="btn small danger" disabled={busy || u.total_xp === 0} onClick={() => void reset(u, "xp")}>Reset XP</button>
            </div>
          </article>
        );
      })}
    </>
  );
}

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// Susunan jawaban disimpan sebagai satu teks. Dipecah lagi menjadi potongan agar bisa diubah.
function splitAnswer(answer: string, options: string[]): string[] | null {
  if (!answer) return [];
  for (const option of options) {
    if (answer === option) return [option];
    if (answer.startsWith(`${option} `)) {
      const rest = splitAnswer(answer.slice(option.length + 1), options.filter((o) => o !== option));
      if (rest) return [option, ...rest];
    }
  }
  return null;
}

function QuestionForm({ lessonId, question, onDone, onCancel }: {
  lessonId: string; question: AdminQuestion | null; onDone: () => Promise<void>; onCancel: () => void;
}) {
  const parts = question ? splitAnswer(question.answer, question.options) ?? [] : [];
  const [type, setType] = useState<"choice" | "arrange">(question?.type ?? "choice");
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [code, setCode] = useState(question?.code ?? "");
  const [right, setRight] = useState(parts.join("\n"));
  const [wrong, setWrong] = useState(question ? question.options.filter((o) => !parts.includes(o)).join("\n") : "");
  const [explanation, setExplanation] = useState(question?.explanation ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const id = question?.id ?? `baru-${lessonId}`;

  async function save(event: FormEvent) {
    event.preventDefault();
    const answer = type === "choice" ? [right.trim()].filter(Boolean) : lines(right);
    const options = [...answer, ...lines(wrong)];
    if (!prompt.trim() || !answer.length || options.length < 2) return setMessage("Isi pertanyaan, jawaban benar, dan minimal dua pilihan.");
    if (new Set(options).size !== options.length) return setMessage("Pilihan tidak boleh kembar.");
    setBusy(true);
    const { error } = await supabase.rpc("admin_save_question", {
      p_id: question?.id ?? null, p_lesson: lessonId, p_type: type, p_prompt: prompt, p_code: code,
      p_options: options, p_answer: answer, p_explanation: explanation,
    });
    setBusy(false);
    if (error) return setMessage(friendly(error));
    await onDone();
  }

  return (
    <form className="card stack question-form" onSubmit={save}>
      <div>
        <label htmlFor={`${id}-type`}>Jenis soal</label>
        <select id={`${id}-type`} value={type} onChange={(e) => setType(e.target.value as "choice" | "arrange")}>
          <option value="choice">Pilihan ganda</option>
          <option value="arrange">Susun kode</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-prompt`}>Pertanyaan</label>
        <input id={`${id}-prompt`} value={prompt} maxLength={500} onChange={(e) => setPrompt(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${id}-code`}>Contoh kode (boleh kosong)</label>
        <textarea id={`${id}-code`} className="editor" rows={3} value={code} maxLength={2000} spellCheck={false} onChange={(e) => setCode(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${id}-right`}>{type === "choice" ? "Jawaban benar" : "Potongan kode, urut sesuai jawaban benar (satu per baris)"}</label>
        {type === "choice"
          ? <input id={`${id}-right`} value={right} maxLength={200} onChange={(e) => setRight(e.target.value)} />
          : <textarea id={`${id}-right`} rows={4} value={right} spellCheck={false} onChange={(e) => setRight(e.target.value)} />}
      </div>
      <div>
        <label htmlFor={`${id}-wrong`}>{type === "choice" ? "Jawaban salah (satu per baris)" : "Potongan pengecoh, boleh kosong (satu per baris)"}</label>
        <textarea id={`${id}-wrong`} rows={3} value={wrong} spellCheck={false} onChange={(e) => setWrong(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${id}-why`}>Penjelasan setelah benar</label>
        <input id={`${id}-why`} value={explanation} maxLength={1000} onChange={(e) => setExplanation(e.target.value)} />
      </div>
      <p className="muted">Urutan pilihan diacak otomatis.</p>
      <p className="feedback bad" role="status">{message}</p>
      <div className="actions">
        <button type="submit" className="btn small" disabled={busy}>{busy ? "Menyimpan…" : "Simpan soal"}</button>
        <button type="button" className="link" onClick={onCancel}>Batal</button>
      </div>
    </form>
  );
}

function LessonPanel({ lesson, onChanged }: { lesson: Lesson; onChanged: () => Promise<void> }) {
  const [questions, setQuestions] = useState<AdminQuestion[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // id soal, atau "baru"
  const [title, setTitle] = useState(lesson.title);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_questions", { p_lesson: lesson.id });
    if (error) return setMessage(friendly(error));
    setQuestions(data as AdminQuestion[]);
  }, [lesson.id]);
  useEffect(() => { void load(); }, [load]);

  async function call(name: string, args: Record<string, unknown>, done: string) {
    const { error } = await supabase.rpc(name, args);
    setMessage(error ? friendly(error) : done);
    if (!error) {
      await load();
      await onChanged();
    }
  }

  async function saved() {
    setEditing(null);
    setMessage("Soal tersimpan.");
    await load();
    await onChanged();
  }

  return (
    <div className="stack admin-lesson">
      <form className="rename" onSubmit={(e) => { e.preventDefault(); void call("admin_save_lesson", { p_id: lesson.id, p_camp: lesson.camp_id, p_title: title }, "Judul tersimpan."); }}>
        <label htmlFor={`judul-${lesson.id}`}>Judul</label>
        <input id={`judul-${lesson.id}`} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" className="btn small" disabled={title.trim() === lesson.title}>Ubah judul</button>
      </form>
      <p className="feedback" role="status">{message}</p>
      {!questions && !message && <p role="status">Memuat soal…</p>}
      {questions?.length === 0 && <p className="notice">Materi ini belum punya soal, jadi belum terlihat oleh pelajar.</p>}
      {questions?.map((q, i) => editing === q.id ? (
        <QuestionForm key={q.id} lessonId={lesson.id} question={q} onDone={saved} onCancel={() => setEditing(null)} />
      ) : (
        <div key={q.id} className="admin-question">
          <span className="grow">
            <strong>{i + 1}. {q.prompt}</strong>
            <small>{q.type === "choice" ? "Pilihan ganda" : "Susun kode"} · jawaban: <code>{q.answer}</code></small>
          </span>
          <button type="button" className="link" onClick={() => setEditing(q.id)} aria-label={`Ubah soal ${i + 1}`}>Ubah</button>
          <button type="button" className="link danger" aria-label={`Hapus soal ${i + 1}`}
            onClick={() => { if (window.confirm(`Hapus soal "${q.prompt}"? Progres pelajar pada soal ini ikut terhapus.`)) void call("admin_delete_question", { p_id: q.id }, "Soal dihapus."); }}>Hapus</button>
        </div>
      ))}
      {editing === "baru"
        ? <QuestionForm lessonId={lesson.id} question={null} onDone={saved} onCancel={() => setEditing(null)} />
        : <button type="button" className="btn small" onClick={() => setEditing("baru")}>Tambah soal</button>}
      {lesson.kind === "lesson" && (
        <button type="button" className="link danger" onClick={() => {
          if (window.confirm(`Hapus materi "${lesson.title}" beserta semua soal dan progres pelajar di dalamnya?`)) void call("admin_delete_lesson", { p_id: lesson.id }, "Materi dihapus.");
        }}>Hapus materi ini</button>
      )}
    </div>
  );
}

function Content() {
  const { camps, refresh } = useStore();
  const [campId, setCampId] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const camp = campId || camps[0]?.id || "";

  // Daftar materi dibaca langsung, karena materi kosong disembunyikan dari tampilan pelajar.
  const load = useCallback(async () => {
    if (!camp) return;
    const { data, error } = await supabase.from("lessons").select("*").eq("camp_id", camp).order("sort");
    if (error) return setMessage(friendly(error));
    setLessons(data as Lesson[]);
  }, [camp]);
  useEffect(() => { void load(); }, [load]);

  const changed = useCallback(async () => {
    await load();
    await refresh();
  }, [load, refresh]);

  async function add(event: FormEvent) {
    event.preventDefault();
    const { data, error } = await supabase.rpc("admin_save_lesson", { p_id: null, p_camp: camp, p_title: title });
    if (error) return setMessage(friendly(error));
    setTitle("");
    setMessage("Materi ditambahkan. Tambahkan soal supaya terlihat oleh pelajar.");
    await changed();
    setOpen(data as string);
  }

  return (
    <>
      <label htmlFor="camp">Camp</label>
      <select id="camp" value={camp} onChange={(e) => { setCampId(e.target.value); setOpen(null); setLessons([]); setMessage(""); }}>
        {camps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {lessons.map((lesson) => (
        <section key={lesson.id} className="card admin-row">
          <button type="button" className="lesson-toggle" aria-expanded={open === lesson.id} onClick={() => setOpen(open === lesson.id ? null : lesson.id)}>
            <strong>{lesson.title}</strong>
            <span className="muted">{lesson.kind === "exam" ? "Ujian" : "Materi"} {open === lesson.id ? "▴" : "▾"}</span>
          </button>
          {open === lesson.id && <LessonPanel lesson={lesson} onChanged={changed} />}
        </section>
      ))}
      <form className="rename" onSubmit={add}>
        <label htmlFor="materi-baru">Materi baru</label>
        <input id="materi-baru" value={title} maxLength={80} placeholder="contoh: Formulir HTML" onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" className="btn small" disabled={title.trim().length < 3}>Tambah materi</button>
      </form>
      <p className="feedback" role="status">{message}</p>
    </>
  );
}

function Admin() {
  const { isAdmin } = useStore();
  const [tab, setTab] = useState<"pengguna" | "materi">("pengguna");

  // Tampilan ini hanya kenyamanan. Hak admin diperiksa lagi oleh server pada tiap aksi.
  if (!isAdmin) return <p>Halaman ini khusus admin.</p>;
  return (
    <>
      <h1>Admin</h1>
      <div className="tabs" role="group" aria-label="Bagian admin">
        <button type="button" aria-pressed={tab === "pengguna"} onClick={() => setTab("pengguna")}>Pengguna</button>
        <button type="button" aria-pressed={tab === "materi"} onClick={() => setTab("materi")}>Materi dan soal</button>
      </div>
      {tab === "pengguna" ? <Users /> : <Content />}
    </>
  );
}

export default function AdminPage() {
  return <Shell><Admin /></Shell>;
}
