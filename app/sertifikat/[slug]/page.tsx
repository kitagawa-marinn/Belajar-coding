"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import Shell, { Logo } from "@/components/Shell";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

function Certificate({ slug }: { slug: string }) {
  const { camps, certificates, userId, refresh } = useStore();
  const camp = camps.find((c) => c.id === slug);
  const certificate = certificates.find((c) => c.camp_id === slug);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!camp) return <p>Camp tidak ditemukan.</p>;
  if (!userId) return <p>Sertifikat hanya untuk akun terdaftar. <Link href="/?daftar=1">Daftar</Link></p>;

  async function claim(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("claim_certificate", { p_camp: slug, p_full_name: name });
    setBusy(false);
    if (error) return setMessage(error.message.includes("syarat") ? "Selesaikan semua materi dan ujian akhir dulu." : "Nama harus 3–60 karakter. Coba lagi.");
    await refresh();
  }

  if (!certificate) {
    return (
      <form className="card stack" onSubmit={claim}>
        <h1>Terbitkan sertifikat {camp.name}</h1>
        <label htmlFor="name">Nama di sertifikat</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <p className="note">Nama ini hanya tampil di sertifikatmu dan tidak bisa diubah setelah terbit.</p>
        <button type="submit" className="btn" disabled={name.trim().length < 3 || busy}>Terbitkan</button>
        <p className="feedback bad" role="status">{message}</p>
      </form>
    );
  }

  return (
    <div className="stack">
      <article className="certificate">
        <Logo />
        <h1>Sertifikat Kelulusan</h1>
        <p>Diberikan kepada</p>
        <p className="name">{certificate.full_name}</p>
        <p>telah menyelesaikan seluruh materi dan ujian akhir camp <strong>{camp.name}</strong>.</p>
        <p className="meta">
          {new Date(certificate.issued_at).toLocaleDateString("id-ID", { dateStyle: "long" })} · Nomor {certificate.number}
        </p>
      </article>
      <button type="button" className="btn no-print" onClick={() => window.print()}>Unduh PDF</button>
    </div>
  );
}

export default function SertifikatPage() {
  const { slug } = useParams<{ slug: string }>();
  return <Shell><Certificate key={slug} slug={slug} /></Shell>;
}
