"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import type { CSSProperties } from "react";
import { Icon, Ring } from "@/components/fx";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";

export default function CampPage() {
  const { slug } = useParams<{ slug: string }>();
  const { camps, lessons, questions, done, userId } = useStore();
  const camp = camps.find((c) => c.id === slug && c.is_available);
  const list = lessons.filter((l) => l.camp_id === slug);
  const finishedCount = list.filter((l) => done.has(l.id)).length;
  const complete = list.length > 0 && finishedCount === list.length;
  const current = list.find((l) => !done.has(l.id));
  const material = list.filter((l) => l.kind === "lesson");
  const total = questions.filter((q) => material.some((l) => l.id === q.lesson_id)).length;

  return (
    <Shell>
      {!camp ? (
        <p>Camp ini belum tersedia. <Link href="/belajar">Lihat camp lain</Link>.</p>
      ) : (
        <>
          <section className="hero">
            <div className="grow">
              <span className="code" aria-hidden="true">{camp.code}</span>
              <h1>Camp {camp.name}</h1>
              <p className="muted">{camp.description}</p>
              <ul className="chips">
                <li>{material.length} materi</li>
                <li>{total} soal latihan</li>
                <li>Hingga {total * 10 + 50} XP</li>
                <li>Sertifikat</li>
              </ul>
            </div>
            <Ring percent={list.length ? Math.round((finishedCount / list.length) * 100) : 0} />
          </section>

          <ol className="path">
            {list.map((lesson, i) => {
              const finished = done.has(lesson.id);
              const unlocked = list.slice(0, i).every((l) => done.has(l.id));
              const exam = lesson.kind === "exam";
              const active = lesson.id === current?.id;
              const count = questions.filter((q) => q.lesson_id === lesson.id).length;
              return (
                <li key={lesson.id} className={finished ? "done" : active ? "current" : undefined} style={{ "--i": i } as CSSProperties}>
                  <span className="node" aria-hidden="true">{finished ? <Icon name="check" /> : unlocked ? i + 1 : <Icon name="lock" />}</span>
                  <details className="task" open={active}>
                    <summary>
                      <span className="grow">
                        <strong>{lesson.title}</strong>
                        <small>{finished ? "Selesai" : exam ? "Nilai lulus minimal 75" : unlocked ? "Terbuka" : "Terkunci"}</small>
                      </span>
                    </summary>
                    <div className="task-body">
                      <span className="muted">
                        {!unlocked && !finished ? "Selesaikan bagian sebelumnya dulu."
                          : exam ? `${count} soal ujian · +50 XP bila lulus pertama kali`
                          : `${count} soal · ${count * 10} XP`}
                      </span>
                      {exam && !userId ? (
                        <Link href="/?daftar=1">Daftar untuk ujian</Link>
                      ) : unlocked ? (
                        <Link className="btn" href={exam ? `/ujian/${camp.id}` : `/latihan/${lesson.id}`}>{finished ? "Ulangi" : "Mulai"}</Link>
                      ) : null}
                    </div>
                  </details>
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
