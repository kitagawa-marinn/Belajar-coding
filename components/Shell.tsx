"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useStore, writeGuest } from "@/lib/store";
import { supabase } from "@/lib/supabase";

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden="true">&lt;/&gt;</span> KodeKuy
    </span>
  );
}

const links = [
  ["/belajar", "Belajar"],
  ["/praktik", "Praktik"],
  ["/peringkat", "Peringkat"],
] as const;

export default function Shell({ children }: { children: ReactNode }) {
  const { ready, failed, userId, username, guest, xp, refresh } = useStore();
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
        {links.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>{label}</Link>
        ))}
        <button type="button" onClick={leave}>Keluar</button>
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
              <span>{xp} XP{!userId && " sementara"}</span>
            </div>
            {!userId && (
              <p className="notice">
                Mode tamu: progres hanya tersimpan di browser ini. <Link href="/?daftar=1">Daftar</Link> untuk menyimpan permanen,
                masuk peringkat, dan mendapat sertifikat.
              </p>
            )}
            {children}
          </>
        )}
      </main>
    </div>
  );
}
