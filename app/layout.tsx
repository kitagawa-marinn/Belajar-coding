import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { StoreProvider } from "@/lib/store";

export const metadata: Metadata = {
  title: { default: "KodeKuy: belajar ngoding", template: "%s · KodeKuy" },
  description: "Belajar pemrograman lewat latihan singkat, praktik kode, dan sertifikat.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <noscript><p className="noscript">Halaman ini memerlukan JavaScript. Aktifkan JavaScript di browsermu, lalu muat ulang.</p></noscript>
        <StoreProvider>{children}</StoreProvider>
      </body>
    </html>
  );
}
