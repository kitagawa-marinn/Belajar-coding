"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Confetti, CountUp, Icon } from "@/components/fx";
import QuestionView from "@/components/QuestionView";
import Shell, { useHeartCountdown } from "@/components/Shell";
import { loseGuestHeart, readGuest, useStore, writeGuest } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type Result = { correct: boolean; explanation: string | null; xp_awarded?: number; total_xp?: number; cost?: boolean };

function Lesson({ id }: { id: string }) {
  const { questions, lessons, userId, guest, solved, hearts, refresh, refreshStats } = useStore();
  const minutes = useHeartCountdown();
  const lesson = lessons.find((l) => l.id === id && l.kind === "lesson");
  const list = questions.filter((q) => q.lesson_id === id);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [score, setScore] = useState({ xp: 0, wrong: [] as string[] });
  const actions = useRef<{ choose: (n: number) => void; enter: () => void }>({ choose: () => {}, enter: () => {} });

  // Pintasan keyboard: angka untuk memilih, Enter untuk memeriksa atau lanjut.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[1-9]$/.test(event.key)) return actions.current.choose(Number(event.key) - 1);
      if (event.key !== "Enter") return;
      const target = event.target as HTMLElement;
      // Tombol dan tautan lain tetap bekerja seperti biasa. Pilihan yang sudah dipilih boleh langsung diperiksa.
      if (target.closest("button, a") && !target.matches('.options button[aria-pressed="true"]')) return;
      event.preventDefault();
      actions.current.enter();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!lesson) return <p>Materi tidak ditemukan. <Link href="/belajar">Kembali</Link></p>;

  if (index >= list.length) {
    const inCamp = lessons.filter((l) => l.camp_id === lesson.camp_id);
    const after = inCamp[inCamp.findIndex((l) => l.id === lesson.id) + 1];
    const accuracy = Math.round(((list.length - score.wrong.length) / list.length) * 100);
    actions.current = { choose: () => {}, enter: () => {} };
    return (
      <div className="card stack finish">
        <Confetti />
        <Icon name="trophy" />
        <h1>Materi selesai</h1>
        <p>Kamu menuntaskan {lesson.title}.</p>
        <ul className="tiles">
          <li><strong>+<CountUp value={score.xp} fromZero /></strong><span>XP didapat</span></li>
          <li><strong><CountUp value={accuracy} fromZero />%</strong><span>Benar sekali coba</span></li>
          <li><strong>{list.length}</strong><span>Soal dikerjakan</span></li>
        </ul>
        {after && (after.kind === "lesson" || userId) && (
          <Link className="btn" href={after.kind === "exam" ? `/ujian/${lesson.camp_id}` : `/latihan/${after.id}`}>
            {after.kind === "exam" ? "Ikuti ujian akhir" : "Materi berikutnya"}
          </Link>
        )}
        <Link href={`/camp/${lesson.camp_id}`}>Kembali ke camp</Link>
      </div>
    );
  }
  const question = list[index];
  // Soal yang sudah pernah benar boleh diulang tanpa memakai nyawa.
  const costsHeart = !solved.has(question.id);

  if (hearts === 0 && costsHeart && !result) {
    actions.current = { choose: () => {}, enter: () => {} };
    return (
      <div className="card stack">
        <h1>Nyawa habis</h1>
        <p>Satu nyawa pulih setiap 30 menit{minutes !== null && `, berikutnya dalam ${minutes} menit`}. Sambil menunggu, kamu bisa berlatih di Praktik.</p>
        <Link className="btn" href="/praktik">Buka Praktik</Link>
        <Link href={`/camp/${lesson.camp_id}`}>Kembali ke camp</Link>
      </div>
    );
  }

  async function check() {
    setBusy(true);
    setError("");
    const answer = picked.join(" ");
    const { data, error: failed } = await supabase
      .rpc(userId ? "submit_answer" : "check_answer", { p_question: question.id, p_answer: answer });
    const row = (data as Result[] | null)?.[0];
    setBusy(false);
    if (failed?.message.includes("nyawa")) return void refreshStats();
    if (failed || !row) return setError("Jawaban belum terkirim. Periksa koneksi lalu coba lagi.");
    // check_answer (tamu) tidak mengirim XP, jadi dihitung dengan aturan yang sama: 10 per soal baru.
    const earned = row.correct ? row.xp_awarded ?? (costsHeart ? 10 : 0) : 0;
    setResult({ ...row, xp_awarded: earned, cost: !row.correct && costsHeart });
    setScore((s) => ({
      xp: s.xp + earned,
      wrong: row.correct || s.wrong.includes(question.id) ? s.wrong : [...s.wrong, question.id],
    }));
    if (!userId) {
      const current = readGuest() ?? guest;
      if (current) {
        if (row.correct) writeGuest({ ...current, solved: { ...current.solved, [question.id]: answer } });
        else if (costsHeart) writeGuest(loseGuestHeart(current));
      }
    }
    await refreshStats(row.total_xp);
  }

  async function next() {
    if (!result?.correct) {
      setResult(null);
      setPicked([]);
      return;
    }
    if (index + 1 >= list.length) await refresh();
    setIndex(index + 1);
    setResult(null);
    setPicked([]);
  }

  actions.current = {
    choose: (n) => {
      const option = question.options[n];
      if (question.type === "choice" && option && !busy && !result) setPicked([option]);
    },
    enter: () => {
      if (result) void next();
      else if (picked.length && !busy) void check();
    },
  };
  const tone = result ? (result.correct ? "ok" : "bad") : undefined;

  return (
    <div className="stack">
      <progress value={index + (result?.correct ? 1 : 0)} max={list.length} aria-label={`Soal ${index + 1} dari ${list.length}`} />
      <p className="muted">
        {lesson.title} · soal {index + 1} dari {list.length}
        <span className="shortcut"> · tekan <kbd>Enter</kbd> untuk memeriksa</span>
      </p>
      <QuestionView key={question.id} question={question} picked={picked} onPick={setPicked} locked={busy || result !== null} tone={tone} shortcuts={question.type === "choice"} />
      <div className={tone ? `feedback ${tone}` : "feedback"} role="status">
        {error || (result && (result.correct
          ? `Benar${result.xp_awarded ? `, +${result.xp_awarded} XP` : ""}. ${result.explanation ?? ""}`
          : result.cost ? "Belum tepat. Nyawamu berkurang satu." : "Belum tepat. Coba lagi."))}
      </div>
      {result?.correct && !!result.xp_awarded && <span key={`xp-${question.id}`} className="xp-float" aria-hidden="true">+{result.xp_awarded} XP</span>}
      {result ? (
        <button type="button" className="btn" onClick={() => void next()}>{result.correct ? "Lanjut" : "Coba lagi"}</button>
      ) : (
        <button type="button" className="btn" disabled={!picked.length || busy} onClick={() => void check()}>{busy ? "Memeriksa…" : "Periksa jawaban"}</button>
      )}
    </div>
  );
}

export default function LatihanPage() {
  const { id } = useParams<{ id: string }>();
  return <Shell><Lesson key={id} id={id} /></Shell>;
}
