"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";

export default function CampPage() {
  const { slug } = useParams<{ slug: string }>();
  const { camps, lessons, done, userId } = useStore();
  const camp = camps.find((c) => c.id === slug && c.is_available);
  const list = lessons.filter((l) => l.camp_id === slug);
  const complete = list.length > 0 && list.every((l) => done.has(l.id));

  return (
    <Shell>
      {!camp ? (
        <p>Camp ini belum tersedia. <Link href="/belajar">Lihat camp lain</Link>.</p>
      ) : (
        <>
          <h1>Camp {camp.name}</h1>
          <ol className="card list">
            {list.map((lesson, i) => {
              const finished = done.has(lesson.id);
              const unlocked = list.slice(0, i).every((l) => done.has(l.id));
              const exam = lesson.kind === "exam";
              return (
                <li key={lesson.id}>
                  <span className={finished ? "dot ok" : "dot"} aria-hidden="true">{finished ? "✓" : i + 1}</span>
                  <span className="grow">
                    <strong>{lesson.title}</strong>
                    <small>{finished ? "Selesai" : exam ? "Nilai lulus minimal 75" : unlocked ? "Terbuka" : "Terkunci"}</small>
                  </span>
                  {exam && !userId ? (
                    <Link href="/?daftar=1">Daftar untuk ujian</Link>
                  ) : unlocked ? (
                    <Link className="btn" href={exam ? `/ujian/${camp.id}` : `/latihan/${lesson.id}`}>{finished ? "Ulangi" : "Mulai"}</Link>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {complete && <Link className="btn" href={`/sertifikat/${camp.id}`}>Lihat sertifikat</Link>}
        </>
      )}
    </Shell>
  );
}
