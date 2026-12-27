"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Confetti, Ring } from "@/components/fx";
import QuestionView from "@/components/QuestionView";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

function Exam({ slug }: { slug: string }) {
  const { lessons, questions, userId, refresh } = useStore();
  const exam = lessons.find((l) => l.camp_id === slug && l.kind === "exam");
  const list = questions.filter((q) => q.lesson_id === exam?.id);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<{ score: number; passed: boolean } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!exam) return <p>Ujian tidak ditemukan. <Link href="/belajar">Kembali</Link></p>;
  if (!userId) return <p>Ujian hanya untuk akun terdaftar. <Link href="/?daftar=1">Daftar</Link></p>;

  async function send() {
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("submit_exam", {
      p_camp: slug,
      p_answers: Object.fromEntries(Object.entries(answers).map(([id, a]) => [id, a.join(" ")])),
    });
    setBusy(false);
    const row = (data as { score: number; passed: boolean }[] | null)?.[0];
    if (error || !row) {
      return setMessage(error?.message.includes("tunggu") ? "Tunggu 1 menit sebelum mencoba lagi."
        : error?.message.includes("materi") ? "Selesaikan semua materi camp ini dulu." : "Ujian belum terkirim. Coba lagi.");
    }
    setResult(row);
    if (row.passed) await refresh();
  }

  if (result) {
    return (
      <div className="card stack finish">
        {result.passed && <Confetti />}
        <Ring percent={result.score} size={140} />
        <h1>Nilai kamu {result.score}</h1>
        <p>{result.passed ? "Lulus. Sertifikatmu bisa diterbitkan." : "Belum lulus, minimal 75. Pelajari lagi materinya, lalu coba lagi setelah 1 menit."}</p>
        <Link className="btn" href={result.passed ? `/sertifikat/${slug}` : `/camp/${slug}`}>{result.passed ? "Terbitkan sertifikat" : "Kembali ke materi"}</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>Ujian akhir</h1>
      <p className="muted">Terjawab {list.filter((q) => answers[q.id]?.length).length} dari {list.length}</p>
      <progress value={list.filter((q) => answers[q.id]?.length).length} max={list.length || 1} aria-label="Soal terjawab" />
      {list.map((q) => (
        <QuestionView key={q.id} question={q} picked={answers[q.id] ?? []} onPick={(a) => setAnswers({ ...answers, [q.id]: a })} locked={busy} />
      ))}
      <p className="feedback bad" role="status">{message}</p>
      <button type="button" className="btn" disabled={busy || list.some((q) => !answers[q.id]?.length)} onClick={() => void send()}>
        {busy ? "Menilai…" : "Kirim ujian"}
      </button>
    </div>
  );
}

export default function UjianPage() {
  const { slug } = useParams<{ slug: string }>();
  return <Shell><Exam key={slug} slug={slug} /></Shell>;
}
