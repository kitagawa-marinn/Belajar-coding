"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="full stack">
      <h1>Ada yang tidak beres</h1>
      <p>Halaman ini gagal ditampilkan. Coba muat ulang sebentar lagi.</p>
      <button type="button" className="btn" onClick={reset}>Coba lagi</button>
    </div>
  );
}
