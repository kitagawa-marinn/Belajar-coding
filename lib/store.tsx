"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase, type Camp, type Certificate, type Lesson, type Question, type Stats } from "./supabase";

// Data tamu hanya cache di browser. Untuk akun, database adalah sumber utamanya.
export type Guest = { name: string; solved: Record<string, string>; hearts?: number; heartsAt?: number };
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

export const MAX_HEARTS = 5;
const REGEN_MS = 30 * 60 * 1000;

// Nyawa tamu dihitung di browser dengan aturan yang sama dengan server.
function guestHearts(guest: Guest | null, now = Date.now()) {
  const since = guest?.heartsAt ?? now;
  const step = Math.floor((now - since) / REGEN_MS);
  const hearts = Math.min(MAX_HEARTS, (guest?.hearts ?? MAX_HEARTS) + step);
  return { hearts, since: since + step * REGEN_MS };
}

export function loseGuestHeart(guest: Guest): Guest {
  const now = Date.now();
  const { hearts, since } = guestHearts(guest, now);
  return { ...guest, hearts: Math.max(0, hearts - 1), heartsAt: hearts === MAX_HEARTS ? now : since };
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
  stats: Stats | null;
  isAdmin: boolean;
};

const empty: State = {
  ready: false, failed: false, userId: null, username: null, guest: null, xp: 0,
  camps: [], lessons: [], questions: [], done: new Set(), solved: new Set(), certificates: [], stats: null, isAdmin: false,
};

type Value = State & {
  hearts: number;
  nextHeartAt: number | null;
  refresh: () => Promise<void>;
  refreshStats: (xp?: number) => Promise<void>;
};

const Ctx = createContext<Value>({ ...empty, hearts: MAX_HEARTS, nextHeartAt: null, refresh: async () => {}, refreshStats: async () => {} });
export const useStore = () => useContext(Ctx);

// Kirim ulang jawaban tamu setelah punya akun. Server memeriksa tiap jawaban lagi.
async function syncGuest(guest: Guest, known: Set<string>) {
  for (const [question, answer] of Object.entries(guest.solved)) {
    if (!known.has(question)) continue;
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

  const allQuestions = questions.data as Question[];
  // Materi yang belum punya soal disembunyikan dari pelajar.
  const filled = new Set(allQuestions.map((q) => q.lesson_id));
  const base: State = {
    ...empty, ready: true,
    camps: camps.data as Camp[], lessons: (lessons.data as Lesson[]).filter((l) => filled.has(l.id)), questions: allQuestions,
  };
  const known = new Set(allQuestions.map((q) => q.id));
  const userId = session.data.session?.user.id ?? null;

  if (!userId) {
    const guest = readGuest();
    const solved = new Set(Object.keys(guest?.solved ?? {}).filter((id) => known.has(id)));
    const done = new Set(
      base.lessons
        .filter((l) => l.kind === "lesson" && base.questions.filter((q) => q.lesson_id === l.id).every((q) => solved.has(q.id)))
        .map((l) => l.id),
    );
    return { ...base, guest, solved, done, xp: solved.size * 10 };
  }

  const guest = readGuest();
  if (guest) await syncGuest(guest, known);

  const [profile, lessonRows, questionRows, certificates, stats, admin] = await Promise.all([
    supabase.from("profiles").select("username,total_xp").eq("id", userId).maybeSingle(),
    supabase.from("lesson_progress").select("lesson_id").eq("completed", true),
    supabase.from("question_progress").select("question_id").not("solved_at", "is", null),
    supabase.from("certificates").select("camp_id,number,full_name,issued_at"),
    supabase.rpc("my_stats"),
    supabase.rpc("is_admin"),
  ]);
  if (profile.error || lessonRows.error || questionRows.error || certificates.error || stats.error) return { ...base, failed: true };

  return {
    ...base,
    userId,
    username: profile.data?.username ?? null,
    xp: profile.data?.total_xp ?? 0,
    done: new Set((lessonRows.data ?? []).map((r) => r.lesson_id as string)),
    solved: new Set((questionRows.data ?? []).map((r) => r.question_id as string)),
    certificates: (certificates.data ?? []) as Certificate[],
    stats: (stats.data as Stats[] | null)?.[0] ?? null,
    isAdmin: admin.data === true,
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

  // Perbarui nyawa, streak, liga, dan XP tanpa memuat ulang semua materi.
  const refreshStats = useCallback(async (xp?: number) => {
    const session = await supabase.auth.getSession();
    if (!session.data.session) {
      const guest = readGuest();
      if (guest) setState((s) => ({ ...s, guest, xp: s.questions.filter((q) => q.id in guest.solved).length * 10 }));
      return;
    }
    const { data } = await supabase.rpc("my_stats");
    setState((s) => ({ ...s, stats: (data as Stats[] | null)?.[0] ?? s.stats, xp: xp ?? s.xp }));
  }, []);

  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      // Dijalankan di luar callback agar tidak mengunci klien auth.
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") setTimeout(() => void refresh(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const local = guestHearts(state.guest);
  const hearts = state.userId ? state.stats?.hearts ?? MAX_HEARTS : local.hearts;
  const nextHeartAt = hearts >= MAX_HEARTS ? null
    : state.userId ? (state.stats?.next_heart_at ? Date.parse(state.stats.next_heart_at) : null)
    : local.since + REGEN_MS;

  return <Ctx.Provider value={{ ...state, hearts, nextHeartAt, refresh, refreshStats }}>{children}</Ctx.Provider>;
}
