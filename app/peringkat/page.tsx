"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type Row = { rank: number; username: string; total_xp: number };

export default function Peringkat() {
  const { username } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void supabase.rpc("leaderboard", { p_limit: 50 }).then(({ data, error }) => {
      if (error) setFailed(true);
      else setRows(data as Row[]);
    });
  }, []);

  return (
    <Shell>
      <h1>Peringkat 50 besar</h1>
      <p className="muted">Hanya username dan XP yang ditampilkan.</p>
      {failed && <p>Peringkat belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.</p>}
      {!failed && !rows && <p role="status">Memuat peringkat…</p>}
      {rows && rows.length === 0 && <p>Belum ada yang masuk peringkat. Selesaikan satu latihan dengan akunmu.</p>}
      {rows && rows.length > 0 && (
        <ol className="card list">
          {rows.map((r) => (
            <li key={r.username} className={r.username === username ? "me" : undefined}>
              <span className="dot">{r.rank}</span>
              <span className="grow"><strong>{r.username}</strong></span>
              <strong>{r.total_xp} XP</strong>
            </li>
          ))}
        </ol>
      )}
    </Shell>
  );
}
