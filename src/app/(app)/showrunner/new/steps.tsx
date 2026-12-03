"use client";

import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { SourcePicker } from "./source-picker";

export type NewVideoStep = "plan" | "settings" | "files";

const STEPS: { id: NewVideoStep; label: string }[] = [
  { id: "plan", label: "Plan" },
  { id: "settings", label: "Settings" },
  { id: "files", label: "Files" },
];

/** New video's step bar (Tom, 2026-12-03): Plan → Settings → Files; any earlier step can be tapped to go back. */
export function NewVideoSteps({
  initialStep,
  planned,
  planTitle,
  planStep,
  initialInstructions,
  brandName,
}: {
  initialStep: NewVideoStep;
  planned: boolean;
  planTitle: string | null;
  planStep: ReactNode;
  initialInstructions: string;
  brandName: string;
}) {
  const [step, setStep] = useState<NewVideoStep>(initialStep);
  const at = STEPS.findIndex((item) => item.id === step);

  function go(next: NewVideoStep) {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <>
      <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Steps">
        {STEPS.map((item, index) => {
          const done = index < at;
          const now = index === at;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => go(item.id)}
                disabled={index > at}
                aria-current={now ? "step" : undefined}
                className="flex w-full flex-col items-start gap-1.5 text-left disabled:cursor-default"
              >
                <span className={`progress-track h-1.5 w-full rounded-full ${done || now ? "progress-fill bg-slate-900" : "bg-slate-200"}`} />
                <span className={`flex items-center gap-1 text-sm ${now ? "font-semibold text-slate-900" : done ? "text-slate-700" : "text-slate-400"}`}>
                  {done ? <Check size={14} aria-hidden="true" /> : <span className="tabular-nums">{index + 1}</span>}
                  {item.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-5">
        {step === "plan" ? (
          <>
            <p className="mb-3 text-sm text-slate-600">Johnny turns your idea into a plan that scores well: what to say first, the key points, b-roll and the ending.</p>
            {planStep}
            {!planned ? (
              <button type="button" onClick={() => go("settings")} className="mt-4 w-full rounded-full border border-slate-300 px-5 py-3 text-base font-semibold text-slate-700">
                Skip planning · Next
              </button>
            ) : null}
          </>
        ) : (
          <>
            {planTitle ? (
              <p className="mb-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
                Plan: <span className="font-semibold">{planTitle}</span>. It is in the instructions; Johnny follows it when he edits.
              </p>
            ) : null}
            <SourcePicker
              stage={step === "files" ? "files" : "settings"}
              onNext={() => go("files")}
              initialInstructions={initialInstructions}
              brandName={brandName}
            />
          </>
        )}
      </div>
    </>
  );
}
