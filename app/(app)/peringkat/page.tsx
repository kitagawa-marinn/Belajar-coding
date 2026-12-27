"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { Icon } from "@/components/fx";
import { useStore } from "@/lib/store";
import { LEAGUES, supabase } from "@/lib/supabase";

type Row = { rank: number; username: string; xp: number };

const cache = new Map<string, Row[]>();

function Board({ kind, me }: { kind: "liga" | "total"; me: string | null }) {
  const key = `${kind}:${me}`;
  const [rows, setRows] = useState<Row[] | null>(() => cache.get(key) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const request = kind === "liga" ? supabase.rpc("league_board") : supabase.rpc("leaderboard", { p_limit: 50 });
    void request.then(({ data, error }) => {
      if (error) return setFailed(true);
      const fresh = (data as { rank: number; username: string; xp?: number; total_xp?: number }[])
        .map((r) => ({ rank: r.rank, username: r.username, xp: r.xp ?? r.total_xp ?? 0 }));
      cache.set(key, fresh);
      setRows(fresh);
    });
  }, [kind, key]);

  if (failed && !rows) return <p>Peringkat belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.</p>;
  if (!rows) return <p role="status">Memuat peringkat…</p>;
  if (!rows.length) return <p>{kind === "liga" ? "Belum ada XP di liga ini minggu ini. Jadilah yang pertama." : "Belum ada yang masuk peringkat."}</p>;
  // Tiga besar tampil sebagai podium bila pesertanya sudah cukup.
  const top = rows.length >= 3 ? rows.slice(0, 3) : [];
  return (
    <>
      {top.length > 0 && (
        <ol className="podium">
          {top.map((r) => (
            <li key={r.username} className={r.username === me ? "me" : undefined}>
              <Icon name="trophy" />
              <strong style={{ display: "block" }}>{r.username}</strong>
              <span>Peringkat {r.rank} · {r.xp} XP</span>
            </li>
          ))}
        </ol>
      )}
      {rows.length > top.length && (
        <ol className="card list">
          {rows.slice(top.length).map((r, i) => (
            <li key={r.username} className={r.username === me ? "me" : undefined} style={{ "--i": Math.min(i, 12) } as CSSProperties}>
              <span className="dot">{r.rank}</span>
              <span className="grow"><strong>{r.username}</strong></span>
              <strong>{r.xp} XP</strong>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function Ranking() {
  const { userId, username, stats } = useStore();
  const [kind, setKind] = useState<"liga" | "total">("liga");

  return (
    <>
      <h1>Peringkat</h1>
      <div className="tabs" role="group" aria-label="Jenis peringkat">
        <button type="button" aria-pressed={kind === "liga"} onClick={() => setKind("liga")}>Liga minggu ini</button>
        <button type="button" aria-pressed={kind === "total"} onClick={() => setKind("total")}>Sepanjang masa</button>
      </div>
      {kind === "total" && <><p className="muted">50 besar. Hanya username dan XP yang ditampilkan.</p><Board key="total" kind="total" me={username} /></>}
      {kind === "liga" && !userId && <p>Liga hanya untuk akun terdaftar. <Link href="/?daftar=1">Daftar</Link> untuk ikut.</p>}
      {kind === "liga" && userId && stats && (
        <>
          <ul className="tiers" aria-label="Tingkatan liga">
            {LEAGUES.map((name, i) => (
              <li key={name} className={i === stats.league - 1 ? "now" : undefined} aria-current={i === stats.league - 1 ? "true" : undefined}>
                <Icon name={i <= stats.league - 1 ? "trophy" : "lock"} />{name}
              </li>
            ))}
          </ul>
          <h2>Liga {LEAGUES[stats.league - 1]} · XP minggu ini: {stats.weekly_xp}</h2>
          <p className="muted">
            Minggu berakhir Senin pukul 00.00 WIB. Tiga besar dengan minimal 50 XP naik liga. Turun satu liga bila seminggu penuh tanpa XP.
          </p>
          <Board key="liga" kind="liga" me={username} />
        </>
      )}
    </>
  );
}

export default function Peringkat() {
  return <Ranking />;
}
