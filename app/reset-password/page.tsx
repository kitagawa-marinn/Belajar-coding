"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Shell";
import { supabase } from "@/lib/supabase";

type Status = "memuat" | "siap" | "tidak-berlaku" | "selesai";

export default function ResetPassword() {
  const [status, setStatus] = useState<Status>("memuat");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("error")) return setStatus("tidak-berlaku");
    // Tautan dari email membuat sesi sementara; getSession menunggu sesi itu siap.
    void supabase.auth.getSession().then(({ data }) => setStatus(data.session ? "siap" : "tidak-berlaku"));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) return setMessage("Password minimal 8 karakter.");
    if (password !== repeat) return setMessage("Kedua password belum sama.");
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (!error) return setStatus("selesai");
    setMessage(error.code === "same_password" ? "Password baru harus berbeda dari yang lama." : "Password belum tersimpan. Coba lagi.");
  }

  return (
    <main className="full stack">
      <Logo />
      <h1>Buat password baru</h1>
      {status === "memuat" && <p role="status">Memuat…</p>}
      {status === "tidak-berlaku" && (
        <>
          <p>Tautan ini sudah tidak berlaku. Minta tautan baru lewat “Lupa password?” di halaman masuk.</p>
          <Link className="btn" href="/">Ke halaman masuk</Link>
        </>
      )}
      {status === "siap" && (
        <form className="stack" onSubmit={save} noValidate>
          <div>
            <label htmlFor="password">Password baru</label>
            <input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label htmlFor="repeat">Ulangi password baru</label>
            <input id="repeat" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </div>
          <button type="submit" className="btn" disabled={!password || !repeat || busy}>{busy ? "Menyimpan…" : "Simpan password"}</button>
          <p className="feedback bad" role="status">{message}</p>
        </form>
      )}
      {status === "selesai" && (
        <>
          <p role="status">Password sudah diganti.</p>
          <Link className="btn" href="/belajar">Lanjut belajar</Link>
        </>
      )}
    </main>
  );
}
