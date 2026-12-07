"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Mic, Square } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { recognitionCtor, transcriptOf, type Recognition } from "@/components/showrunner/speech";
import { MOMENT_TEXT_MAX } from "@/lib/showrunner/editorial";
import { captureMoment, type MomentFormState } from "./actions";

const START: MomentFormState = { error: null };

/** The example in the empty box. Tab in an empty box puts it in (Tom, 2026-12-06), handy for a quick try. */
const EXAMPLE = "An investor client called. Their lender wants statements by Friday for a closing…";

/**
 * The capture box. The mic starts by itself when the screen opens (Tom, 2026-12-06: "it should automatically start
 * the microphone so I can begin dictating"); what is heard lands in the box, where Tom can fix it before Tell Johnny.
 * The mic button stops and restarts it. Browsers without speech recognition, or a blocked mic, just get the box.
 * collapsed (Spark, Tom 2026-12-06: "no need for this to be its own screen"): only the red What just happened? button
 * shows; tapping it opens the box in place and starts the mic (the tap is the gesture the browser wants).
 * Johnny's take takes 10-30 seconds; the button says so while it runs.
 */
export function CaptureForm({ forPlan, collapsed = false }: { forPlan: string | null; collapsed?: boolean }) {
  const [state, action] = useActionState(captureMoment, START);
  // ?capture=1 (What just happened? on the Videos page made this video): open at once, mic on.
  const search = useSearchParams();
  const capture = search.get("capture") === "1";
  // ?seed= (Start the next episode): the new problem from the last Part 2, ready to say more about.
  const seed = search.get("seed")?.slice(0, 300) ?? "";
  const [text, setText] = useState(seed ? `${seed} ` : "");
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [open, setOpen] = useState(!collapsed || capture);
  const recognition = useRef<Recognition | null>(null);
  const before = useRef("");
  const box = useRef<HTMLTextAreaElement>(null);

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      // A callback, not a direct setState, so this can run from the opening effect.
      void Promise.resolve().then(() => setMicNote("This browser can’t take dictation here. Type it, or use the mic on your keyboard."));
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    // New words go after whatever is already in the box.
    before.current = box.current?.value.trim() ?? "";
    r.onresult = (event) => {
      const heard = transcriptOf(event.results).trim();
      setText([before.current, heard].filter(Boolean).join(" ").slice(0, MOMENT_TEXT_MAX));
    };
    r.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setMicNote("The microphone is blocked for this site. Allow it, or type instead.");
      }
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

  useEffect(() => {
    if (!collapsed || capture) start();
    return () => recognition.current?.abort();
    // Start once, when the screen opens (the collapsed form waits for its button).
  }, [collapsed, capture]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          start();
        }}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white hover:bg-red-700"
      >
        <Mic size={18} aria-hidden="true" /> What just happened?
      </button>
    );
  }

  return (
    <form action={action} onSubmit={stop} className={`${collapsed ? "" : "mt-4 "}space-y-3`}>
      {forPlan ? <input type="hidden" name="forPlan" value={forPlan} /> : null}
      <label htmlFor="moment-text" className="sr-only">What happened</label>
      <textarea
          ref={box}
          id="moment-text"
          name="text"
          required
          rows={9}
          maxLength={MOMENT_TEXT_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Tab" && !event.shiftKey && !text.trim()) {
              event.preventDefault();
              setText(EXAMPLE);
            }
          }}
          placeholder={listening ? "Listening… say what happened." : EXAMPLE}
          className="block w-full rounded-2xl border border-slate-300 bg-white p-4 text-base leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-pressed={listening}
          aria-label={listening ? "Listening. Tap to stop" : "Tap to talk"}
          className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-white ${
            listening ? "animate-pulse bg-slate-900" : "bg-slate-700 hover:bg-slate-900"
          }`}
        >
          {listening ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
          {listening ? "Listening… tap to stop" : "Talk"}
        </button>
      {micNote ? <p className="text-sm text-amber-800">{micNote}</p> : null}
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      <PendingButton
        pendingText="Johnny is reading it…"
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        Submit
      </PendingButton>
    </form>
  );
}
