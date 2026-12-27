"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { CountUp, Icon, type IconName } from "@/components/fx";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";

const order = (i: number) => ({ "--i": i }) as CSSProperties;
const filters = ["Semua", "Dipelajari", "Selesai"] as const;

function Dashboard() {
  const { camps, lessons, done, certificates, xp, hearts, stats, userId, username, guest } = useStore();
  const [filter, setFilter] = useState<(typeof filters)[number]>("Semua");
  const [search, setSearch] = useState("");

  const open = camps.filter((c) => c.is_available).map((camp) => {
    const all = lessons.filter((l) => l.camp_id === camp.id);
    const finished = all.filter((l) => done.has(l.id)).length;
    return { ...camp, all, finished, percent: all.length ? Math.round((finished / all.length) * 100) : 0 };
  });
  const started = open.filter((c) => c.finished > 0);
  const current = started.find((c) => c.percent < 100) ?? open.find((c) => c.percent < 100);
  const nextLesson = current?.all.find((l) => !done.has(l.id));
  const lessonCount = lessons.filter((l) => l.kind === "lesson" && done.has(l.id)).length;

  const medals: [string, string, IconName, boolean][] = [
    ["Langkah pertama", "Selesaikan 1 materi", "star", lessonCount >= 1],
    ["Rajin", "Selesaikan 5 materi", "book", lessonCount >= 5],
    ["Penjelajah", "Belajar di 3 camp", "bolt", started.length >= 3],
    ["Seratus XP", "Kumpulkan 100 XP", "check", xp >= 100],
    ["Api menyala", "Streak 3 hari", "flame", (stats?.best_streak ?? 0) >= 3],
    ["Bersertifikat", "Raih 1 sertifikat", "trophy", certificates.length >= 1],
  ];
  const shown = open.filter((c) =>
    (filter === "Semua" || (filter === "Selesai" ? c.percent === 100 : c.finished > 0 && c.percent < 100))
    && `${c.name} ${c.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  const soon = camps.filter((c) => !c.is_available);
  const tiles: [IconName, number, string][] = [
    ["bolt", xp, "Total XP"],
    ["check", lessonCount, "Materi selesai"],
    ["book", started.length, "Camp dipelajari"],
    userId ? ["flame", stats?.streak ?? 0, "Hari beruntun"] : ["heart", hearts, "Nyawa tersisa"],
  ];

  return (
    <>
      <section className="hero">
        <div>
          <h1>Halo, {userId ? username ?? "pelajar" : guest?.name}!</h1>
          <p className="muted">{nextLesson ? <>Berikutnya: <strong>{nextLesson.title}</strong> di camp {current!.name}.</> : "Semua materi sudah selesai. Keren."}</p>
        </div>
        {nextLesson && <Link className="btn" href={`/camp/${current!.id}`}>{started.length ? "Lanjutkan belajar" : "Buka materi pertama"}</Link>}
      </section>

      <ul className="tiles">
        {tiles.map(([icon, value, label], i) => (
          <li key={label} style={order(i)}><Icon name={icon} /><strong><CountUp value={value} fromZero /></strong><span>{label}</span></li>
        ))}
      </ul>

      <h2>Lencana · {medals.filter((m) => m[3]).length}/{medals.length}</h2>
      <ul className="medals">
        {medals.map(([name, how, icon, earned], i) => (
          <li key={name} className={earned ? "earned" : undefined} style={order(i)}>
            <Icon name={earned ? icon : "lock"} />
            <strong>{name}</strong>
            <small>{earned ? "Diraih" : how}</small>
          </li>
        ))}
      </ul>

      <h2>Pilih camp</h2>
      <p className="muted">Setiap camp yang diselesaikan memberi satu sertifikat.</p>
      <div className="filters">
        {filters.map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}
        <input type="search" aria-label="Cari camp" placeholder="Cari camp…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {!shown.length && <p role="status">Belum ada camp yang cocok.</p>}
      <div className="grid">
        {shown.map((camp, i) => (
          <Link key={camp.id} href={`/camp/${camp.id}`} className="card camp" style={order(Math.min(i, 10))}>
            <span className="code" aria-hidden="true">{camp.code}</span>
            <strong>{camp.name}</strong>
            <span className="muted">{camp.description}</span>
            <progress value={camp.percent} max={100} aria-label={`Kemajuan ${camp.name}`} />
            <span className="muted">{certificates.some((c) => c.camp_id === camp.id) ? "Sertifikat terbit" : `${camp.percent}% selesai`}</span>
          </Link>
        ))}
      </div>
      {soon.length > 0 && (
        <>
          <h2>Segera hadir</h2>
          <ul className="badges">{soon.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
        </>
      )}
    </>
  );
}

export default function Belajar() {
  return <Shell><Dashboard /></Shell>;
}
