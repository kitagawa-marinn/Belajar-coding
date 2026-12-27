"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CountUp, Icon } from "@/components/fx";
import { MAX_HEARTS, useStore, writeGuest } from "@/lib/store";
import { supabase } from "@/lib/supabase";

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden="true">&lt;/&gt;</span> KodeKuy
    </span>
  );
}

// Sisa menit sampai satu nyawa pulih. Diperbarui tiap 15 detik selama nyawa belum penuh.
export function useHeartCountdown() {
  const { nextHeartAt, refreshStats } = useStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!nextHeartAt) return;
    setNow(Date.now());
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= nextHeartAt) void refreshStats();
    }, 15000);
    return () => clearInterval(timer);
  }, [nextHeartAt, refreshStats]);
  return nextHeartAt ? Math.max(1, Math.ceil((nextHeartAt - now) / 60000)) : null;
}

const links = [
  ["/belajar", "Belajar", "book"],
  ["/praktik", "Praktik", "bolt"],
  ["/peringkat", "Peringkat", "trophy"],
] as const;

export default function Shell({ children }: { children: ReactNode }) {
  const { ready, failed, userId, username, guest, xp, hearts, stats, isAdmin, refresh } = useStore();
  const minutes = useHeartCountdown();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (ready && !failed && !userId && !guest) router.replace("/");
  }, [ready, failed, userId, guest, router]);

  async function leave() {
    if (userId) await supabase.auth.signOut();
    else {
      if (!window.confirm("Keluar dari mode tamu akan menghapus progres tamu di browser ini. Lanjutkan?")) return;
      writeGuest(null);
      await refresh();
    }
    router.replace("/");
  }

  return (
    <div className="shell">
      <nav className="side" aria-label="Menu utama">
        <Logo />
        {links.map(([href, label, icon]) => (
          <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}><Icon name={icon} />{label}</Link>
        ))}
        {isAdmin && <Link href="/admin" aria-current={path.startsWith("/admin") ? "page" : undefined}><Icon name="star" />Admin</Link>}
        <button type="button" onClick={leave}><Icon name="lock" />Keluar</button>
      </nav>
      <main className="content">
        {!ready && <p role="status">Memuat…</p>}
        {ready && failed && (
          <div className="card stack">
            <h1>Data belum bisa dimuat</h1>
            <p>Periksa koneksi internetmu, lalu coba lagi.</p>
            <button type="button" className="btn" onClick={() => void refresh()}>Coba lagi</button>
          </div>
        )}
        {ready && !failed && (userId || guest) && (
          <>
            <div className="who">
              <span><strong>{userId ? username ?? "Tanpa username" : guest!.name}</strong>{!userId && " (tamu)"}</span>
              <ul className="stats">
                <li className="hearts"><Icon key={hearts} name="heart" /> {hearts}/{MAX_HEARTS} nyawa{minutes !== null && <small> · +1 dalam {minutes} mnt</small>}</li>
                {userId && stats && (
                  <li className={stats.done_today ? "streak lit" : "streak"}>
                    <Icon name="flame" /> Streak {stats.streak} hari{!stats.done_today && <small> · belum latihan hari ini</small>}
                  </li>
                )}
                <li className="xp"><Icon name="bolt" /> <CountUp value={xp} /> XP{!userId && " sementara"}</li>
              </ul>
            </div>
            {!userId && (
              <p className="notice">
                Mode tamu: progres hanya tersimpan di browser ini. <Link href="/?daftar=1">Daftar</Link> untuk menyimpan permanen,
                masuk peringkat, dan mendapat sertifikat.
              </p>
            )}
            <div key={path} className="view">{children}</div>
          </>
        )}
      </main>
    </div>
  );
}
