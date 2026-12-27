"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "@/components/Shell";
import { useStore, writeGuest } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type Mode = "masuk" | "daftar" | "tamu" | "lupa";
type Field = "username" | "email" | "password";

const USERNAME = /^[A-Za-z0-9_]{3,20}$/;
const EMAIL = /^\S+@\S+\.\S+$/;

function authMessage(code: string | undefined) {
  switch (code) {
    case "invalid_credentials": return "Email atau password salah.";
    case "email_not_confirmed": return "Email belum dikonfirmasi. Cek kotak masukmu.";
    case "user_already_exists": return "Email ini sudah terdaftar. Pilih Masuk.";
    case "weak_password": return "Password terlalu lemah. Pakai minimal 8 karakter.";
    case "over_email_send_rate_limit":
    case "email_address_not_authorized": return "Email belum bisa dikirim saat ini. Coba lagi nanti.";
    default: return "Belum berhasil. Periksa koneksi lalu coba lagi.";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { ready, userId, guest, camps, refresh } = useStore();
  const [mode, setMode] = useState<Mode>("masuk");
  const [values, setValues] = useState({ username: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("daftar")) setMode("daftar");
  }, []);
  useEffect(() => {
    if (ready && userId) router.replace("/belajar");
  }, [ready, userId, router]);

  const fields: Field[] = mode === "lupa" ? ["email"] : mode === "masuk" ? ["email", "password"] : mode === "daftar" ? ["username", "email", "password"] : ["username"];
  const empty = fields.some((f) => !values[f].trim());
  const available = camps.filter((c) => c.is_available).length;

  function check(field: Field) {
    const v = values[field];
    if (!v) return "";
    if (field === "username" && !USERNAME.test(v)) return "Pakai 3–20 huruf, angka, atau garis bawah, tanpa spasi.";
    if (field === "email" && !EMAIL.test(v)) return "Format email belum benar, contoh: nama@email.com.";
    if (field === "password" && mode === "daftar" && v.length < 8) return "Password minimal 8 karakter.";
    return "";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = Object.fromEntries(fields.map((f) => [f, check(f)]));
    setErrors(found);
    setMessage("");
    if (Object.values(found).some(Boolean)) return;

    setBusy(true);
    try {
      if (mode === "tamu") {
        writeGuest({ ...guest, name: values.username, solved: guest?.solved ?? {} });
        await refresh();
        router.push("/belajar");
        return;
      }
      if (mode === "lupa") {
        const { error } = await supabase.auth.resetPasswordForEmail(values.email, { redirectTo: `${window.location.origin}/reset-password` });
        return setMessage(error ? authMessage(error.code) : "Jika email itu terdaftar, tautan reset sudah dikirim. Cek juga folder spam.");
      }
      if (mode === "masuk") {
        const { error } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password });
        if (error) setMessage(authMessage(error.code));
        return;
      }
      const free = await supabase.rpc("username_available", { p_name: values.username });
      if (free.error) return setMessage(authMessage(undefined));
      if (!free.data) return setErrors({ username: "Username ini sudah dipakai. Pilih yang lain." });
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: { data: { username: values.username }, emailRedirectTo: window.location.origin },
      });
      if (error) setMessage(authMessage(error.code));
      else if (!data.session) setMessage("Cek emailmu untuk mengonfirmasi akun, lalu masuk. Jika email ini sudah terdaftar, langsung pilih Masuk.");
    } catch {
      setMessage(authMessage(undefined));
    } finally {
      setBusy(false);
    }
  }

  function input(field: Field, label: string, type: string, autoComplete: string, placeholder: string, hint: ReactNode) {
    return (
      <div className="field">
        <label htmlFor={field}>{label}</label>
        <input
          id={field}
          type={type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={values[field]}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={`${field}-note`}
          onChange={(e) => {
            setValues({ ...values, [field]: e.target.value });
            setErrors({ ...errors, [field]: "" });
          }}
          onBlur={() => setErrors((old) => ({ ...old, [field]: check(field) }))}
        />
        {/* Tinggi baris ini tetap, jadi pesan error tidak menggeser tata letak. */}
        <p id={`${field}-note`} className={errors[field] ? "note bad" : "note"} aria-live="polite">{errors[field] || hint}</p>
      </div>
    );
  }

  const label = mode === "masuk" ? "Masuk" : mode === "daftar" ? "Buat akun" : mode === "tamu" ? "Coba sebagai tamu" : "Kirim tautan reset";
  function switchTo(next: Mode) {
    setMode(next);
    setErrors({});
    setMessage("");
  }

  return (
    <div className="login">
      <header className="l-head">
        <Logo />
        <h1>Kuasai pemrograman, buktikan dengan <em>sertifikat</em>.</h1>
      </header>

      <main className="l-form">
        <div className="form-box">
          <div className="tabs" role="group" aria-label="Cara masuk">
            {(["masuk", "daftar", "tamu"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => switchTo(m)}>
                {m === "masuk" ? "Masuk" : m === "daftar" ? "Daftar" : "Tamu"}
              </button>
            ))}
          </div>
          <p className="muted">
            {mode === "lupa"
              ? "Masukkan email akunmu. Kami kirim tautan untuk membuat password baru."
              : mode === "tamu"
              ? "Progres tamu hanya tersimpan sementara di browser ini. Hilang jika data browser dihapus."
              : "Progres akun tersimpan di server, jadi bisa dilanjutkan dari perangkat lain."}
          </p>
          <form onSubmit={submit} noValidate>
            {(mode === "daftar" || mode === "tamu") && input("username", "Username", "text", "username", "contoh: budi_dev", "Jangan pakai nama lengkap asli. Username tampil di peringkat.")}
            {mode !== "tamu" && input("email", "Email", "email", "email", "nama@email.com", "Hanya untuk masuk, tidak ditampilkan.")}
            {(mode === "masuk" || mode === "daftar") && input("password", "Password", "password", mode === "daftar" ? "new-password" : "current-password", "",
              mode === "daftar" ? "Minimal 8 karakter." : <button type="button" className="link" onClick={() => switchTo("lupa")}>Lupa password?</button>)}
            <button type="submit" className="btn wide" disabled={empty || busy}>{busy ? "Memproses…" : label}</button>
            <p className="note" style={{ visibility: empty ? "visible" : "hidden" }}>Isi semua kolom untuk mengaktifkan tombol.</p>
          </form>
          {mode === "lupa" && <button type="button" className="link" onClick={() => switchTo("masuk")}>Kembali ke Masuk</button>}
          <p className="form-message" role="status">{message}</p>
        </div>
      </main>

      <div className="l-extra">
        <p className="lead">Materi bertahap, latihan singkat, dan praktik menulis kode di browser.</p>
        <ul className="badges">
          <li>{available ? `${available} camp tersedia` : "Banyak bahasa"}</li>
          <li>Gratis</li>
          <li>Tanpa install</li>
        </ul>
        <figure className="code-card">
          <figcaption><span aria-hidden="true" className="dots"><i /><i /><i /></span> pelajar.js</figcaption>
          <pre><code><b>const</b> pelajar = {"{"}{"\n"}  nama: <s>&quot;kamu&quot;</s>,{"\n"}  target: <s>&quot;jago ngoding&quot;</s>,{"\n"}{"}"};</code></pre>
        </figure>
      </div>
    </div>
  );
}
