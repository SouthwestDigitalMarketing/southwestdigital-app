"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Keyboard, Loader2, Mic, Pencil, Send, X } from "lucide-react";
import type { PhaseId } from "@/lib/showrunner/phases";

/**
 * Johnny as a sheet over the current screen (Tom, 2026-12-05). Johnny is the showrunner: producer and director; the
 * AI editors work for him. He opens ready for voice, with "Noisy? Type instead". Before changing anything he lists
 * what he understood; only Do it acts. Replaces Change something, Talk to the editors and Request changes here.
 *
 * API (POST /api/showrunner/johnny):
 *   { step: "understand", planId, phase, message } -> { items: string[], reply?: string, token: string }
 *   { step: "apply", planId, phase, token }        -> { done: boolean, message: string, href?: string }
 */

type Mode = "voice" | "text";
const MODE_KEY = "showrunner-johnny-mode";

type Turn =
  | { id: number; from: "you"; text: string }
  | { id: number; from: "johnny"; kind: "ask"; reply: string; items: string[]; token: string; ask: string; answer: "open" | "yes" | "no" }
  | { id: number; from: "johnny"; kind: "say"; text: string; href?: string; error?: boolean };

type Understand = { items: string[]; reply?: string; token: string };
type Apply = { done: boolean; message: string; href?: string };

// The browser's speech recognition (Chrome ships it as webkitSpeechRecognition); not in TypeScript's DOM types.
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function savedMode(): Mode {
  try {
    return window.localStorage.getItem(MODE_KEY) === "text" ? "text" : "voice";
  } catch {
    return "voice";
  }
}

function saveMode(mode: Mode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Private window or blocked storage: the mode just is not remembered.
  }
}

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/showrunner/johnny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || "Johnny could not answer. Try again.");
  return data;
}

const FOCUSABLE = 'button:not([disabled]), [href], textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** [startText] opens the sheet in text mode with that message ready to edit and send (Review's "Ask Johnny to fix these"). */
export function JohnnyModal({ planId, phase, onClose, startText }: { planId: string; phase: PhaseId; onClose: () => void; startText?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(startText ? "text" : "voice");
  const [voiceOk, setVoiceOk] = useState(true);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState(startText ?? "");
  const startsTyped = useRef(Boolean(startText));
  const [heard, setHeard] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState<"understand" | "apply" | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const nextId = useRef(1);
  const heardRef = useRef("");

  const id = () => nextId.current++;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  // Voice when the browser has it and Tom last used it; text otherwise.
  useEffect(() => {
    const ok = recognitionCtor() !== null;
    setVoiceOk(ok);
    // A prepared message opens typed, without changing the remembered mode.
    setMode(ok && !startsTyped.current ? savedMode() : "text");
  }, []);

  // Focus inside on open, Escape closes, Tab stays inside, the page behind does not scroll.
  useEffect(() => {
    const el = sheet.current;
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const locked = [document.body, ...Array.from(document.querySelectorAll<HTMLElement>("main.app-shell-main"))];
    const before = locked.map((node) => node.style.overflow);
    locked.forEach((node) => (node.style.overflow = "hidden"));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      locked.forEach((node, at) => (node.style.overflow = before[at]));
      recognition.current?.abort();
    };
  }, []);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  useEffect(() => {
    if (mode === "text") textBox.current?.focus();
  }, [mode]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 20000);
      if (!text || busy) return;
      // After Not quite, Johnny gets the earlier ask and his wrong list along with the correction.
      const last = [...turns].reverse().find((turn) => turn.from === "johnny" && "kind" in turn && turn.kind === "ask");
      const message =
        last && last.from === "johnny" && last.kind === "ask" && last.answer === "no"
          ? `Earlier I asked: "${last.ask}"\nYou understood:\n${last.items.map((item, at) => `${at + 1}. ${item}`).join("\n")}\nThat was not quite right. ${text}`
          : text;
      setTurns((all) => [...all, { id: id(), from: "you", text }]);
      setDraft("");
      setBusy("understand");
      try {
        const data = await post<Understand>({ step: "understand", planId, phase, message });
        const items = Array.isArray(data.items) ? data.items.filter((item) => typeof item === "string" && item.trim()) : [];
        if (items.length === 0 || !data.token) {
          setTurns((all) => [...all, { id: id(), from: "johnny", kind: "say", text: data.reply || "I'm not sure what to change. Say it another way?" }]);
        } else {
          setTurns((all) => [
            ...all,
            { id: id(), from: "johnny", kind: "ask", reply: data.reply || "Here's what I heard:", items, token: data.token, ask: message, answer: "open" },
          ]);
        }
      } catch (error) {
        setTurns((all) => [...all, { id: id(), from: "johnny", kind: "say", text: error instanceof Error ? error.message : "Johnny could not answer. Try again.", error: true }]);
      } finally {
        setBusy(null);
      }
    },
    [busy, phase, planId, turns],
  );

  async function answer(turnId: number, yes: boolean) {
    const turn = turns.find((t) => t.id === turnId);
    if (!turn || turn.from !== "johnny" || turn.kind !== "ask" || turn.answer !== "open" || busy) return;
    setTurns((all) => all.map((t) => (t.id === turnId && t.from === "johnny" && t.kind === "ask" ? { ...t, answer: yes ? "yes" : "no" } : t)));
    if (!yes) {
      setTurns((all) => [...all, { id: id(), from: "johnny", kind: "say", text: "Okay. What did I get wrong? Tell me and I'll list it again before I change anything." }]);
      if (mode === "text") textBox.current?.focus();
      return;
    }
    setBusy("apply");
    try {
      const data = await post<Apply>({ step: "apply", planId, phase, token: turn.token });
      // The page behind the sheet shows the change when Tom closes Johnny (revalidatePath alone does not refresh it).
      if (data.done) router.refresh();
      setTurns((all) => [...all, { id: id(), from: "johnny", kind: "say", text: data.message || (data.done ? "Done." : "That did not go through."), href: data.href, error: !data.done }]);
    } catch (error) {
      // Let Tom try Do it again.
      setTurns((all) => [
        ...all.map((t) => (t.id === turnId && t.from === "johnny" && t.kind === "ask" ? { ...t, answer: "open" as const } : t)),
        { id: id(), from: "johnny", kind: "say", text: error instanceof Error ? error.message : "That did not go through. Try again.", error: true },
      ]);
    } finally {
      setBusy(null);
    }
  }

  function switchMode(next: Mode) {
    recognition.current?.abort();
    setListening(false);
    setHeard("");
    setMode(next);
    saveMode(next);
  }

  function listen() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setVoiceOk(false);
      switchMode("text");
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    heardRef.current = "";
    setHeard("");
    r.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
        else interim += result[0].transcript;
      }
      heardRef.current = finalText + interim;
      setHeard(heardRef.current);
    };
    r.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setTurns((all) => [...all, { id: id(), from: "johnny", kind: "say", text: "The microphone is blocked. Type instead, or allow the mic for this site.", error: true }]);
      }
    };
    r.onend = () => {
      setListening(false);
      recognition.current = null;
      const said = heardRef.current.trim();
      setHeard("");
      if (said) void send(said);
    };
    recognition.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setVoiceOk(false);
      switchMode("text");
    }
  }

  return (
    <div data-no-swipe className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-slate-900/50" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="johnny-title"
        className="relative flex max-h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-lg font-extrabold text-white">J</span>
          <div className="min-w-0 flex-1">
            <h2 id="johnny-title" className="font-semibold text-slate-900">Johnny</h2>
            <p className="text-xs text-slate-500">Showrunner · the editors work for him</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Johnny"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div ref={thread} className="flex min-h-32 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
          {turns.length === 0 ? (
            <p className="text-slate-500">Tell me what to change on this video. I&apos;ll say back what I heard before I touch anything.</p>
          ) : null}
          {turns.map((turn) =>
            turn.from === "you" ? (
              <p key={turn.id} className="ml-8 self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-slate-100 px-3 py-2 text-slate-900">
                {turn.text}
              </p>
            ) : turn.kind === "ask" ? (
              <div key={turn.id} className="mr-4 rounded-2xl rounded-bl-md border border-slate-200 p-3 text-slate-800">
                <p className="font-semibold">{turn.reply}</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  {turn.items.map((item, at) => (
                    <li key={at}>{item}</li>
                  ))}
                </ol>
                {turn.answer === "open" ? (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void answer(turn.id, true)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff0000] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {busy === "apply" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Do it
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void answer(turn.id, false)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Pencil size={15} aria-hidden="true" /> Not quite
                    </button>
                  </div>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-slate-500">{turn.answer === "yes" ? "You said: Do it" : "You said: Not quite"}</p>
                )}
              </div>
            ) : (
              <p
                key={turn.id}
                className={`mr-4 whitespace-pre-wrap rounded-2xl rounded-bl-md px-3 py-2 ${turn.error ? "bg-rose-50 text-rose-900" : "bg-emerald-50 text-emerald-950"}`}
              >
                {turn.text}
                {turn.href ? (
                  <>
                    {" "}
                    <Link href={turn.href} onClick={onClose} className="inline-flex min-h-10 items-center font-semibold underline">
                      See it ›
                    </Link>
                  </>
                ) : null}
              </p>
            ),
          )}
          {busy === "understand" ? (
            <p className="flex items-center gap-2 text-slate-500">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Johnny is thinking…
            </p>
          ) : null}
        </div>

        <div className="border-t border-slate-200 px-4 pb-4 pt-3">
          {mode === "voice" ? (
            <div className="flex flex-col items-center gap-2">
              {heard ? <p className="w-full rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{heard}</p> : null}
              <button
                type="button"
                data-autofocus
                onClick={listen}
                disabled={busy !== null}
                aria-pressed={listening}
                aria-label={listening ? "Listening. Tap to stop" : "Tap and talk to Johnny"}
                className={`flex h-20 w-20 items-center justify-center rounded-full text-white shadow-md disabled:opacity-60 ${
                  listening ? "animate-pulse bg-[#ff0000]" : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                <Mic size={32} aria-hidden="true" />
              </button>
              <p className="text-xs text-slate-500">{listening ? "Listening… tap to stop" : "Tap and talk"}</p>
              <button
                type="button"
                onClick={() => switchMode("text")}
                className="flex h-10 items-center gap-1.5 px-2 text-sm font-semibold text-slate-600 underline"
              >
                <Keyboard size={15} aria-hidden="true" /> Noisy? Type instead
              </button>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void send(draft);
              }}
              className="flex flex-col gap-2"
            >
              <div className="flex items-end gap-2">
                <label htmlFor="johnny-text" className="sr-only">Message to Johnny</label>
                <textarea
                  id="johnny-text"
                  ref={textBox}
                  data-autofocus
                  rows={2}
                  value={draft}
                  maxLength={20000}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void send(draft);
                    }
                  }}
                  placeholder="Tell Johnny what to change"
                  className="min-h-12 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy !== null || !draft.trim()}
                  aria-label="Send to Johnny"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#ff0000] text-white hover:bg-red-700 disabled:bg-slate-300"
                >
                  <Send size={18} aria-hidden="true" />
                </button>
              </div>
              {voiceOk ? (
                <button
                  type="button"
                  onClick={() => switchMode("voice")}
                  className="flex h-10 items-center justify-center gap-1.5 text-sm font-semibold text-slate-600 underline"
                >
                  <Mic size={15} aria-hidden="true" /> Use voice
                </button>
              ) : null}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
