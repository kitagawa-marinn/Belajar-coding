"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
        <h1>Ada yang tidak beres</h1>
        <p>Situs gagal ditampilkan. Coba muat ulang sebentar lagi.</p>
        <button type="button" onClick={reset}>Coba lagi</button>
      </body>
    </html>
  );
}
