import type { ReactNode } from "react";

// Dipasang ulang tiap pindah halaman, jadi halaman baru muncul dengan halus.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page">{children}</div>;
}
