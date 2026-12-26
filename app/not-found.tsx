import Link from "next/link";

export default function NotFound() {
  return (
    <div className="full stack">
      <h1>Halaman tidak ditemukan</h1>
      <Link href="/belajar">Kembali belajar</Link>
    </div>
  );
}
