"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Sheet } from "@/components/showrunner/phases/improve/Sheet";
import { recognitionCtor, transcriptOf, type Recognition } from "@/components/showrunner/speech";

/**
 * Change this episode (Tom, 2026-12-06): a pop-up with a large box and voice input. Tom says what the episode should be
 * instead (his saved words for it fill the box); onSubmit hands it to Johnny (the slot then shows his rewrite as a
 * preview, and accepting it saves these words with the episode).
 */
export function DirectionSheet({ episode, initial = "", busy, onSubmit, onClose, heading = "Change this episode", placeholder, action = "Rewrite this episode", optional = false, intro }: {
  episode: string;
  /** The box may be left empty (Tom's notes on an angle are optional). */
  optional?: boolean;
  /** What the box is for, above it (default: the Change wording). */
  intro?: string;
  heading?: string;
  placeholder?: string;
  action?: string;
  /** What Tom said for this episode before, to add to or correct. */
  initial?: string;
  busy: boolean;
  onSubmit: (direction: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const before = useRef("");
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setMicNote("This browser can’t take dictation here. Type it, or use the mic on your keyboard.");
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    before.current = box.current?.value.trim() ?? "";
    r.onresult = (event) => {
      const heard = transcriptOf(event.results).trim();
      setText([before.current, heard].filter(Boolean).join(" ").slice(0, 2000));
    };
    r.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") setMicNote("The microphone is blocked for this site. Allow it, or type instead.");
    };
    r.onstart = () => {
      setListening(true);
      setMicNote(null);
    };
    r.onend = () => {
      setListening(false);
      recognition.current = null;
    };
    recognition.current = r;
    try {
      r.start();
    } catch {
      recognition.current = null;
    }
  }

  function stop() {
    recognition.current?.stop();
  }

  return (
    <Sheet
      id="direction-sheet"
      kicker={episode}
      heading={heading}
      onClose={() => {
        stop();
        onClose();
      }}
    >
      <div className="space-y-3 pb-2">
        <label htmlFor="direction-text" className="block text-sm text-slate-600">
          {intro ?? "What should it be instead? Johnny takes what you say as fact."}
        </label>
        <textarea
          id="direction-text"
          ref={box}
          autoFocus
          rows={10}
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder ?? "Start at the beginning: when and how I bought the Rodeo, and why it became the firm's work vehicle."}
          className="block min-h-56 w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-pressed={listening}
          className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-white ${
            listening ? "animate-pulse bg-slate-900" : "bg-slate-700 hover:bg-slate-900"
          }`}
        >
          {listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
          {listening ? "Listening… tap to stop" : "Talk"}
        </button>
        {micNote ? <p className="text-sm text-amber-800">{micNote}</p> : null}
        <button
          type="button"
          disabled={busy || (!optional && text.trim().length < 5)}
          onClick={() => {
            stop();
            onSubmit(text.trim());
          }}
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? "Rewriting…" : action}
        </button>
      </div>
    </Sheet>
  );
}
