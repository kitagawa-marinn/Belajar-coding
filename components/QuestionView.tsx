"use client";

import type { Question } from "@/lib/supabase";

// Pilihan ganda: pilih satu. Susun kode: ketuk potongan sesuai urutan. Jawaban = gabungan dengan spasi.
export default function QuestionView({ question, picked, onPick, locked, tone, shortcuts }: {
  question: Question;
  picked: string[];
  onPick: (next: string[]) => void;
  locked: boolean;
  tone?: "ok" | "bad";
  shortcuts?: boolean;
}) {
  const arrange = question.type === "arrange";
  return (
    <fieldset className={tone ? `question ${tone}` : "question"} disabled={locked}>
      <legend>{question.prompt}</legend>
      {question.code && <pre className="code-block"><code>{question.code}</code></pre>}
      {arrange && (
        <div className="code-block answer" aria-live="polite">
          {picked.length === 0 && <span className="placeholder">Ketuk potongan kode sesuai urutan</span>}
          {picked.map((token) => (
            <button key={token} type="button" onClick={() => onPick(picked.filter((t) => t !== token))} aria-label={`Lepas ${token}`}>{token}</button>
          ))}
        </div>
      )}
      <div className={arrange ? "tokens" : "options"}>
        {question.options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-pressed={picked.includes(option)}
            disabled={arrange && picked.includes(option)}
            onClick={() => onPick(arrange ? [...picked, option] : [option])}
          >
            {shortcuts && <kbd aria-hidden="true">{i + 1}</kbd>}
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
