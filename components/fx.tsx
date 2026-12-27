"use client";

import { useEffect, useRef, useState } from "react";

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Ikon buatan sendiri, mengikuti warna teks.
const paths = {
  flame: "M12 2c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6.500C10 8 11 9 11 10c2-2 1.500-5 1-8z",
  heart: "M12 21 4 13a5 5 0 0 1 8-6 5 5 0 0 1 8 6z",
  bolt: "M13 2 4 14h6l-1 8 9-12h-6z",
  check: "M4 12.500 9.500 18 20 6.500 18 4.500 9.500 14 6 10.500z",
  lock: "M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z",
  star: "m12 2 3 6.500 7 .8-5 4.800 1.400 7-6.400-3.600-6.400 3.600 1.400-7-5-4.800 7-.8z",
  book: "M4 4h7v17H4zM13 4h7v17h-7z",
  trophy: "M7 3h10v2h4v3a5 5 0 0 1-4.500 5 5 5 0 0 1-3.500 3v3h4v3H7v-3h4v-3a5 5 0 0 1-3.500-3A5 5 0 0 1 3 8V5h4zM5 7v1a3 3 0 0 0 2 2.800V7zm14 0h-2v3.800A3 3 0 0 0 19 8z",
} as const;
export type IconName = keyof typeof paths;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} fill="currentColor" /></svg>;
}

// Angka yang bergerak naik atau turun saat nilainya berubah.
export function CountUp({ value, fromZero = false }: { value: number; fromZero?: boolean }) {
  const [shown, setShown] = useState(fromZero ? 0 : value);
  const current = useRef(shown);
  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    if (reducedMotion()) { current.current = value; setShown(value); return; }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      current.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      setShown(current.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}

export function Ring({ percent, size = 96 }: { percent: number; size?: number }) {
  const [drawn, setDrawn] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(percent)); return () => cancelAnimationFrame(id); }, [percent]);
  return (
    <div className="ring" role="img" aria-label={`${percent}% selesai`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15.9155" className="ring-track" />
        <circle cx="18" cy="18" r="15.9155" className="ring-value" strokeDasharray={`${drawn} 100`} />
      </svg>
      <strong>{percent}%</strong>
    </div>
  );
}

export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || reducedMotion()) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#60a5fa", "#4ade80", "#fbbf24", "#f472b6", "#eef2fb"];
    const bits = Array.from({ length: 130 }, (_, i) => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 120, y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
      size: 5 + Math.random() * 6, spin: Math.random() * Math.PI, color: colors[i % colors.length],
    }));
    let frame = 0;
    const start = performance.now();
    const draw = (now: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const b of bits) {
        b.x += b.vx; b.y += b.vy; b.vy += 0.38; b.vx *= 0.99; b.spin += 0.2;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.spin);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      }
      if (now - start < 2200) frame = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

// Kartu kode yang "diketik". Teks lengkap tetap memegang ukuran agar tata letak tidak bergeser.
const code: [string, string?][] = [["const", "k"], [" pelajar = {\n  nama: "], ['"kamu"', "s"], [",\n  target: "], ['"jago ngoding"', "s"], [",\n};"]];
const total = code.reduce((n, [text]) => n + text.length, 0);

export function TypingCode() {
  const [count, setCount] = useState(total);
  useEffect(() => {
    if (reducedMotion()) return;
    let n = 0;
    setCount(0);
    const timer = setInterval(() => {
      setCount(++n);
      if (n >= total) clearInterval(timer);
    }, 45);
    return () => clearInterval(timer);
  }, []);
  const render = (limit: number) => {
    let left = limit;
    return code.map(([text, kind], i) => {
      const part = text.slice(0, Math.max(0, left));
      left -= text.length;
      return kind === "k" ? <b key={i}>{part}</b> : kind === "s" ? <s key={i}>{part}</s> : <span key={i}>{part}</span>;
    });
  };
  return (
    <pre className="typing">
      <code className="ghost">{render(total)}</code>
      <code aria-hidden="true">{render(count)}<i className="caret" /></code>
    </pre>
  );
}
