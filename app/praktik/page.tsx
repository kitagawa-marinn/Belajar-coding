"use client";

import { useState, type CSSProperties } from "react";
import { Confetti } from "@/components/fx";
import Shell from "@/components/Shell";

// Latihan bebas: kode dijalankan di browser, jadi sengaja tidak memberi XP.
const tasks = [
  { title: "Sapa pengguna", brief: 'Buat fungsi sapa(nama) yang mengembalikan "Halo, " diikuti nama.', starter: "function sapa(nama) {\n  \n}", tests: [['sapa("Ayu")', "Halo, Ayu"], ['sapa("Budi")', "Halo, Budi"]] },
  { title: "Kali dua", brief: "Buat fungsi dua(n) yang mengembalikan n dikali dua.", starter: "function dua(n) {\n  \n}", tests: [["dua(4)", 8], ["dua(0)", 0]] },
  { title: "Bilangan genap", brief: "Buat fungsi genap(n) yang mengembalikan true jika n genap.", starter: "function genap(n) {\n  \n}", tests: [["genap(2)", true], ["genap(7)", false]] },
];

const worker = `onmessage = ({ data }) => {
  try {
    postMessage(data.tests.map(([call, want]) => {
      const got = new Function(data.code + "\\nreturn (" + call + ");")();
      return { call, ok: got === want, text: JSON.stringify(got) ?? "undefined" };
    }));
  } catch (error) { postMessage(String(error)); }
};`;

type Result = { call: string; ok: boolean; text: string }[] | string | null;

export default function Praktik() {
  const [index, setIndex] = useState(0);
  const [code, setCode] = useState(tasks[0].starter);
  const [result, setResult] = useState<Result>(null);
  const [running, setRunning] = useState(false);
  const task = tasks[index];

  function run() {
    setRunning(true);
    setResult(null);
    const url = URL.createObjectURL(new Blob([worker], { type: "text/javascript" }));
    const thread = new Worker(url);
    const stop = (value: Result) => {
      clearTimeout(timer);
      thread.terminate();
      URL.revokeObjectURL(url);
      setResult(value);
      setRunning(false);
    };
    const timer = setTimeout(() => stop("Kode berjalan terlalu lama. Cek apakah ada perulangan tanpa henti."), 2000);
    thread.onmessage = (event) => stop(event.data);
    thread.postMessage({ code, tests: task.tests });
  }

  return (
    <Shell>
      <h1>Praktik JavaScript</h1>
      <div className="tabs" role="group" aria-label="Pilih tantangan">
        {tasks.map((t, i) => (
          <button key={t.title} type="button" aria-pressed={i === index} onClick={() => { setIndex(i); setCode(t.starter); setResult(null); }}>{t.title}</button>
        ))}
      </div>
      <p>{task.brief}</p>
      <label htmlFor="code" className="muted">script.js</label>
      <textarea id="code" className="editor" value={code} onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !running) run(); }} spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={9} />
      <button type="button" className="btn" onClick={run} disabled={running}>{running ? "Menjalankan…" : "Jalankan tes"}</button>
      <span className="muted shortcut"> atau tekan <kbd>Ctrl</kbd> + <kbd>Enter</kbd></span>
      <div className="terminal" role="status">
        <p className="muted">$ node tes.js</p>
        {running && <p>Menjalankan tes…</p>}
        {typeof result === "string" && <p className="bad">{result}</p>}
        {Array.isArray(result) && result.map((r, i) => (
          <p key={r.call} className={r.ok ? "ok" : "bad"} style={{ "--i": i } as CSSProperties}>{r.ok ? "Lolos" : "Gagal"}: {r.call} menghasilkan {r.text}</p>
        ))}
        {Array.isArray(result) && (
          <p style={{ "--i": result.length } as CSSProperties}>{result.filter((r) => r.ok).length}/{result.length} tes berhasil</p>
        )}
      </div>
      {Array.isArray(result) && result.every((r) => r.ok) && <Confetti />}
    </Shell>
  );
}
