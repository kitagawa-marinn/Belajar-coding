import { createClient } from "@supabase/supabase-js";

// Hanya kunci publishable yang boleh ada di browser. Data dijaga oleh RLS dan fungsi database.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:54321",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "kunci-belum-diisi",
);

export type Camp = { id: string; code: string; name: string; description: string; sort: number; is_available: boolean };
export type Lesson = { id: string; camp_id: string; title: string; sort: number; kind: "lesson" | "exam" };
export type Question = { id: string; lesson_id: string; sort: number; type: "choice" | "arrange"; prompt: string; code: string | null; options: string[] };
export type Certificate = { camp_id: string; number: string; full_name: string; issued_at: string };
