"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Check, ChevronRight, Pencil, Sparkles } from "lucide-react";
import type { Script, ScriptPart } from "@/lib/showrunner/script";
import {
  clock,
  diffVersions,
  readSeconds,
  requiredSections,
  wordCount,
  WORDS_PER_MINUTE,
  type PartScore,
  type ScriptAnalysis,
  type Segment,
} from "@/lib/showrunner/script-analyze";
import { editPartVersion, type EditPartState } from "./actions";
import { AnalyzeSheet } from "./AnalyzeSheet";

const LABEL: Record<ScriptPart["kind"], string> = { open: "Cold open", intro: "Your intro", beat: "Beat", end: "Ending" };

const STRIPE: Record<number, string> = { 1: "bg-rose-500", 2: "bg-rose-400", 3: "bg-amber-400", 4: "bg-emerald-400", 5: "bg-emerald-500" };

function Dots({ value }: { value: number }) {
  return (
    <span aria-label={`Strength ${value} of 5`} className="tracking-[0.15em]">
      {"●".repeat(value)}
      <span className="text-slate-300">{"●".repeat(5 - value)}</span>
    </span>
  );
}

function Tracked({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((segment, at) =>
        segment.op === "same" ? (
          <span key={at}>{segment.text}</span>
        ) : segment.op === "del" ? (
          <s key={at} className="text-rose-600 decoration-rose-500">
            {segment.text}
          </s>
        ) : (
          <span key={at} className="rounded bg-emerald-100 text-emerald-900">
            {segment.text}
          </span>
        ),
      )}
    </>
  );
}

/** Energy per part, wide as its words; low parts flagged as drop risk with the time they start. */
function EnergyStrip({ parts, scores }: { parts: ScriptPart[]; scores: (PartScore | null)[] | null }) {
  const words = parts.map((part) => Math.max(wordCount(part.say), 1));
  const starts = words.map((_, index) => (words.slice(0, index).reduce((sum, count) => sum + count, 0) / WORDS_PER_MINUTE) * 60);
  const risk = scores ? scores.findIndex((score) => score !== null && score.energy <= 2) : -1;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>Energy</span>
        {!scores ? (
          <span className="normal-case">Analyze to see it</span>
        ) : risk >= 0 ? (
          <span className="normal-case text-rose-600">▲ drop risk at {clock(starts[risk])}</span>
        ) : (
          <span className="normal-case text-emerald-700">No drop risk</span>
        )}
      </p>
      <div className="mt-2 flex h-8 items-end gap-0.5" aria-hidden="true">
        {parts.map((part, index) => {
          const score = scores?.[index] ?? null;
          return (
            <span
              key={`${index}-${part.name}`}
              style={{ flexGrow: words[index], height: score ? `${score.energy * 20}%` : "30%" }}
              className={`min-w-1 basis-0 rounded-sm ${score ? STRIPE[score.energy] : "bg-slate-200"}`}
              title={part.name}
            />
          );
        })}
      </div>
    </div>
  );
}

function EditPart({ planId, index, say, onDone }: { planId: string; index: number; say: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(editPartVersion, { error: null } as EditPartState);
  useEffect(() => {
    if (state.savedAt) onDone();
  }, [state.savedAt, onDone]);
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="id" value={planId} />
      <input type="hidden" name="index" value={index} />
      <textarea name="say" required maxLength={2000} rows={6} defaultValue={say} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-base text-slate-900" />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="min-h-10 flex-1 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white disabled:bg-slate-400">
          {pending ? "Saving…" : "Save as new version"}
        </button>
        <button type="button" onClick={onDone} className="min-h-10 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-700">
          Cancel
        </button>
      </div>
      {state.error && !pending ? <p role="alert" className="text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}

/**
 * Phase 3: the living script (Tom, 2026-12-05). Read time, a version switcher with tracked changes against the
 * version before, an energy strip, a strength per part (from the last Analyze), the required Pitch and Watch next
 * sections, and Analyze script as a sheet over the page.
 */
export function ScriptView({
  planId,
  title,
  versions,
  analysis,
}: {
  planId: string;
  title: string;
  /** Oldest first; the last is current. */
  versions: Script[];
  analysis: ScriptAnalysis | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const latest = versions.length - 1;
  const latestAt = versions[latest].at;
  // Which version is on screen, by its time; null (or a version that is gone) = the newest, so a new version from
  // Apply, an edit or Johnny shows at once.
  const [shownAt, setShownAt] = useState<string | null>(null);
  // The part being edited, tied to the version it was opened on.
  const [editing, setEditingState] = useState<{ at: string; index: number } | null>(null);
  // The Score page links here with analyze=1.
  const [analyzing, setAnalyzing] = useState(() => search.get("analyze") === "1");
  const found = shownAt === null ? -1 : versions.findIndex((v) => v.at === shownAt);
  const at = found >= 0 ? found : latest;
  const isCurrent = at === latest;
  const editingIndex = editing && editing.at === latestAt ? editing.index : null;
  const setShown = (index: number) => setShownAt(index === latest ? null : versions[index].at);
  const setEditing = (index: number | null) => setEditingState(index === null ? null : { at: latestAt, index });

  function closeAnalyze() {
    setAnalyzing(false);
    if (search.get("analyze")) {
      const params = new URLSearchParams(search.toString());
      params.delete("analyze");
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }
  }

  const version = versions[at];
  const { parts, removed } = useMemo(() => diffVersions(at > 0 ? versions[at - 1] : null, version), [versions, at, version]);
  const scores = analysis && analysis.forAt === version.at ? analysis.parts : null;
  const required = requiredSections(version.parts);
  const words = version.parts.reduce((sum, part) => sum + wordCount(part.say), 0);
  const label = (index: number, part: ScriptPart) => {
    if (part.kind === "beat") {
      const beat = version.parts.slice(0, index + 1).filter((p) => p.kind === "beat").length;
      return /pitch/i.test(part.name) ? "Pitch" : `Beat ${beat} · ${part.name}`;
    }
    return part.name && part.name !== LABEL[part.kind] ? part.name : LABEL[part.kind];
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {clock(readSeconds(version.parts))} read · {words.toLocaleString("en-US")} words
        </span>
        {versions.length > 1 ? (
          <div role="group" aria-label="Script versions" className="flex max-w-full gap-1 overflow-x-auto">
            {versions.map((v, index) => (
              <button
                key={v.at}
                type="button"
                onClick={() => setShown(index)}
                aria-pressed={index === at}
                className={`min-h-10 min-w-10 shrink-0 rounded-full px-2.5 text-sm font-semibold ${
                  index === at ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700"
                }`}
              >
                v{index + 1}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {!isCurrent ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          You are looking at v{at + 1}. Changes shown against v{at}.{" "}
          <button type="button" onClick={() => setShown(latest)} className="font-semibold underline">
            Back to v{latest + 1}
          </button>
        </p>
      ) : at > 0 ? (
        <p className="text-xs text-slate-500">
          Changes since v{at}
          {version.ask ? `: ${version.ask}` : "."}
        </p>
      ) : null}

      <EnergyStrip parts={version.parts} scores={scores} />

      {isCurrent ? (
        <button
          type="button"
          onClick={() => setAnalyzing(true)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white"
        >
          <Sparkles size={18} aria-hidden="true" /> Analyze script
        </button>
      ) : null}

      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        {(
          [
            ["Pitch", required.pitch],
            ["Watch next", required.watchNext],
          ] as const
        ).map(([name, where]) => (
          <span
            key={name}
            className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 ${where === null ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}
          >
            {where === null ? <AlertTriangle size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
            {name}
            {where === null ? " missing" : ""}
          </span>
        ))}
      </div>
      {required.pitch === null || required.watchNext === null ? (
        <p className="text-xs text-slate-500">
          Every script needs a Pitch (a funny mid-video ad for realestatebookkeeper.com) and a Watch next (a reason to watch another video). Analyze script drafts the missing ones.
        </p>
      ) : null}

      <ol className="space-y-2">
        {parts.map((change, index) => {
          const part = change.part;
          const score = scores?.[index] ?? null;
          return (
            <li key={`${index}-${part.name}`} className="flex overflow-hidden rounded-xl border border-slate-200 bg-white">
              <span aria-hidden="true" className={`w-1.5 shrink-0 ${score ? STRIPE[score.strength] : "bg-slate-200"}`} />
              <div className="min-w-0 flex-1 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {label(index, part)}
                    {part.kind === "intro" ? " · fixed" : score ? (
                      <>
                        {" · "}
                        <Dots value={score.strength} />
                      </>
                    ) : null}
                  </p>
                  {isCurrent && part.kind !== "intro" && editingIndex !== index ? (
                    <button
                      type="button"
                      onClick={() => setEditing(index)}
                      aria-label={`Edit ${part.name}`}
                      className="-mr-1 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                {editingIndex === index && isCurrent ? (
                  <EditPart planId={planId} index={index} say={part.say} onDone={() => setEditing(null)} />
                ) : (
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-800">
                    &ldquo;{change.segments && at > 0 ? <Tracked segments={change.segments} /> : part.say}&rdquo;
                  </p>
                )}
                {at > 0 && change.segments === null ? <p className="mt-1 text-xs font-semibold text-emerald-700">New in v{at + 1}</p> : null}
                {at > 0 && change.segments && change.changed ? <p className="mt-1 text-xs text-slate-500">✎ changed in v{at + 1}</p> : null}
                {score?.note ? <p className="mt-1 text-xs text-amber-700">⚑ {score.note}</p> : null}
                {part.tip ? <p className="mt-1 text-xs text-slate-500">{part.tip}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {removed.length ? (
        <p className="text-xs text-slate-500">
          Removed in v{at + 1}: {removed.map((part) => part.name).join(", ")}
        </p>
      ) : null}

      <Link
        href={`/showrunner/video/${encodeURIComponent(planId)}?phase=beats`}
        className="flex min-h-12 items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 text-base font-semibold text-white"
      >
        Script done · Beats <ChevronRight size={18} aria-hidden="true" />
      </Link>

      {analyzing ? <AnalyzeSheet planId={planId} title={title} onClose={closeAnalyze} /> : null}
    </div>
  );
}
