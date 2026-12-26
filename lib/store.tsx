"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase, type Camp, type Certificate, type Lesson, type Question } from "./supabase";

// Data tamu hanya cache di browser. Untuk akun, database adalah sumber utamanya.
export type Guest = { name: string; solved: Record<string, string> };
const GUEST_KEY = "kodekuy_tamu";

export function readGuest(): Guest | null {
  try {
    const raw = localStorage.getItem(GUEST_KEY);
    const data = raw ? (JSON.parse(raw) as Guest) : null;
    return data && typeof data.name === "string" && data.solved ? data : null;
  } catch {
    return null;
  }
}

export function writeGuest(guest: Guest | null) {
  try {
    if (guest) localStorage.setItem(GUEST_KEY, JSON.stringify(guest));
    else localStorage.removeItem(GUEST_KEY);
  } catch {
    // Penyimpanan diblokir: progres tamu hanya bertahan selama tab terbuka.
  }
}

type State = {
  ready: boolean;
  failed: boolean;
  userId: string | null;
  username: string | null;
  guest: Guest | null;
  xp: number;
  camps: Camp[];
  lessons: Lesson[];
  questions: Question[];
  done: Set<string>;
  solved: Set<string>;
  certificates: Certificate[];
};

const empty: State = {
  ready: false, failed: false, userId: null, username: null, guest: null, xp: 0,
  camps: [], lessons: [], questions: [], done: new Set(), solved: new Set(), certificates: [],
};

const Ctx = createContext<State & { refresh: () => Promise<void> }>({ ...empty, refresh: async () => {} });
export const useStore = () => useContext(Ctx);

// Kirim ulang jawaban tamu setelah punya akun. Server memeriksa tiap jawaban lagi.
async function syncGuest(guest: Guest) {
  for (const [question, answer] of Object.entries(guest.solved)) {
    const { error } = await supabase.rpc("submit_answer", { p_question: question, p_answer: answer });
    if (error) return;
  }
  writeGuest(null);
}

async function load(): Promise<State> {
  const [camps, lessons, questions, session] = await Promise.all([
    supabase.from("camps").select("*").order("sort"),
    supabase.from("lessons").select("*").order("sort"),
    supabase.from("questions").select("*").order("sort"),
    supabase.auth.getSession(),
  ]);
  if (camps.error || lessons.error || questions.error) return { ...empty, ready: true, failed: true };

  const base: State = {
    ...empty, ready: true,
    camps: camps.data as Camp[], lessons: lessons.data as Lesson[], questions: questions.data as Question[],
  };
  const userId = session.data.session?.user.id ?? null;

  if (!userId) {
    const guest = readGuest();
    const solved = new Set(Object.keys(guest?.solved ?? {}));
    const done = new Set(
      base.lessons
        .filter((l) => l.kind === "lesson" && base.questions.filter((q) => q.lesson_id === l.id).every((q) => solved.has(q.id)))
        .map((l) => l.id),
    );
    return { ...base, guest, solved, done, xp: solved.size * 10 };
  }

  const guest = readGuest();
  if (guest) await syncGuest(guest);

  const [profile, lessonRows, questionRows, certificates] = await Promise.all([
    supabase.from("profiles").select("username,total_xp").eq("id", userId).maybeSingle(),
    supabase.from("lesson_progress").select("lesson_id").eq("completed", true),
    supabase.from("question_progress").select("question_id").not("solved_at", "is", null),
    supabase.from("certificates").select("camp_id,number,full_name,issued_at"),
  ]);
  if (profile.error || lessonRows.error || questionRows.error || certificates.error) return { ...base, failed: true };

  return {
    ...base,
    userId,
    username: profile.data?.username ?? null,
    xp: profile.data?.total_xp ?? 0,
    done: new Set((lessonRows.data ?? []).map((r) => r.lesson_id as string)),
    solved: new Set((questionRows.data ?? []).map((r) => r.question_id as string)),
    certificates: (certificates.data ?? []) as Certificate[],
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(empty);
  const refresh = useCallback(async () => {
    try {
      setState(await load());
    } catch {
      setState({ ...empty, ready: true, failed: true });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      // Dijalankan di luar callback agar tidak mengunci klien auth.
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") setTimeout(() => void refresh(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  return <Ctx.Provider value={{ ...state, refresh }}>{children}</Ctx.Provider>;
}
