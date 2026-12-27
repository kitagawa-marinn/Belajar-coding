"use client";

import Link from "next/link";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";

export default function Belajar() {
  const { camps, lessons, done, certificates } = useStore();
  const open = camps.filter((c) => c.is_available);
  const soon = camps.filter((c) => !c.is_available);

  return (
    <Shell>
      <h1>Pilih camp</h1>
      <p className="muted">Setiap camp yang diselesaikan memberi satu sertifikat.</p>
      <div className="grid">
        {open.map((camp) => {
          const all = lessons.filter((l) => l.camp_id === camp.id);
          const percent = all.length ? Math.round((all.filter((l) => done.has(l.id)).length / all.length) * 100) : 0;
          return (
            <Link key={camp.id} href={`/camp/${camp.id}`} className="card camp">
              <span className="code" aria-hidden="true">{camp.code}</span>
              <strong>{camp.name}</strong>
              <span className="muted">{camp.description}</span>
              <progress value={percent} max={100} aria-label={`Kemajuan ${camp.name}`} />
              <span className="muted">{certificates.some((c) => c.camp_id === camp.id) ? "Sertifikat terbit" : `${percent}% selesai`}</span>
            </Link>
          );
        })}
      </div>
      {soon.length > 0 && (
        <>
          <h2>Segera hadir</h2>
          <ul className="badges soon">
            {soon.map((c) => <li key={c.id}>{c.name}</li>)}
          </ul>
        </>
      )}
    </Shell>
  );
}
