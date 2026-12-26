"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import QuestionView from "@/components/QuestionView";
import Shell from "@/components/Shell";
import { readGuest, useStore, writeGuest } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type Result = { correct: boolean; explanation: string | null; xp_awarded?: number };

function Lesson({ id }: { id: string }) {
  const { questions, lessons, userId, guest, refresh } = useStore();
  const lesson = lessons.find((l) => l.id === id && l.kind === "lesson");
  const list = questions.filter((q) => q.lesson_id === id);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!lesson) return <p>Materi tidak ditemukan. <Link href="/belajar">Kembali</Link></p>;

  if (index >= list.length) {
    return (
      <div className="card stack">
        <h1>Materi selesai</h1>
        <p>Kamu menuntaskan {lesson.title}.</p>
        <Link className="btn" href={`/camp/${lesson.camp_id}`}>Kembali ke camp</Link>
      </div>
    );
  }
  const question = list[index];

  async function check() {
    setBusy(true);
    setError("");
    const answer = picked.join(" ");
    const { data, error: failed } = await supabase
      .rpc(userId ? "submit_answer" : "check_answer", { p_question: question.id, p_answer: answer });
    const row = (data as Result[] | null)?.[0];
    setBusy(false);
    if (failed || !row) return setError("Jawaban belum terkirim. Periksa koneksi lalu coba lagi.");
    setResult(row);
    if (row.correct && !userId) {
      const current = readGuest() ?? guest;
      if (current) writeGuest({ ...current, solved: { ...current.solved, [question.id]: answer } });
    }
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

  return (
    <div className="stack">
      <progress value={index} max={list.length} aria-label={`Soal ${index + 1} dari ${list.length}`} />
      <p className="muted">{lesson.title} · soal {index + 1} dari {list.length}</p>
      <QuestionView question={question} picked={picked} onPick={setPicked} locked={busy || result !== null} />
      <div className={result ? (result.correct ? "feedback ok" : "feedback bad") : "feedback"} role="status">
        {error || (result && (result.correct
          ? `Benar${result.xp_awarded ? `, +${result.xp_awarded} XP` : ""}. ${result.explanation ?? ""}`
          : "Belum tepat. Coba lagi."))}
      </div>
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
