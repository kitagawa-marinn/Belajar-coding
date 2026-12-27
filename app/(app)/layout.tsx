import type { ReactNode } from "react";
import Shell from "@/components/Shell";

// Menu dan bilah atas dipasang sekali di sini, jadi tidak ikut dimuat ulang saat pindah halaman.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
