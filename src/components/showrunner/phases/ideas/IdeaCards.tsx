"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { pickIdea } from "@/app/(app)/showrunner/video/ideas-actions";
import type { GeneratedIdea } from "@/lib/showrunner/idea-generator";
import { Waiting } from "../script/Waiting";
import { IdeaEvidence } from "./IdeaEvidence";

async function askIdeas(planId: string, shown: string[], focus: string | null): Promise<{ ideas: GeneratedIdea[] } | { error: string }> {
  try {
    const response = await fetch("/api/showrunner/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, shown, ...(focus ? { focus } : {}) }),
    });
    const data = (await response.json().catch(() => null)) as { ideas?: GeneratedIdea[]; error?: string } | null;
    if (!response.ok || !data?.ideas) return { error: data?.error ?? "Johnny could not think of ideas. Try again." };
    return { ideas: data.ideas };
  } catch {
    return { error: "No connection. Try again." };
  }
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{children}</span>;
}

/** Give me ideas, the idea cards and 5 more. The ideas live only on this screen until Tom uses one. */
export function IdeaCards({
  planId,
  hasConcept,
  planned = false,
  filmed = false,
  hasDemand = false,
  topics = [],
}: {
  planId: string;
  hasConcept: boolean;
  /** Plan it has run: a new idea no longer matches the plan until Plan it runs again. */
  planned?: boolean;
  /** Filming started: the idea is locked (pickIdea refuses), so Use this is hidden. */
  filmed?: boolean;
  /** Map has saved search data: ideas come with "People search" evidence. */
  hasDemand?: boolean;
  /** The channel map's topic names (?focus= must be one of them). */
  topics?: string[];
}) {
  const router = useRouter();
  const asked = useSearchParams().get("focus")?.trim().toLowerCase() ?? "";
  const focus = asked ? (topics.find((topic) => topic.toLowerCase() === asked) ?? null) : null;
  const [ideas, setIdeas] = useState<GeneratedIdea[]>([]);
  const [loading, setLoading] = useState(false);
  const [using, setUsing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/showrunner/video/${encodeURIComponent(planId)}`;

  async function ask() {
    setLoading(true);
    setError(null);
    const result = await askIdeas(planId, ideas.map((idea) => idea.title), focus);
    setLoading(false);
    if ("error" in result) setError(result.error);
    else setIdeas((before) => [...before, ...result.ideas]);
  }

  async function use(index: number) {
    setUsing(index);
    setError(null);
    const result = await pickIdea(planId, ideas[index]).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!result.ok) {
      setUsing(null);
      setError(result.error);
      return;
    }
    router.push(result.href);
  }

  const busy = loading || using !== null;
  return (
    <div className="space-y-3">
      {focus ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-950">
          <span>
            <span className="font-semibold">Ideas for:</span> {focus}
          </span>
          <Link href={`${base}?phase=ideas`} className="inline-flex min-h-10 items-center font-semibold underline underline-offset-2">
            Any topic
          </Link>
        </div>
      ) : null}
      {ideas.length > 0 ? (
        <ul className="space-y-3">
          {ideas.map((idea, index) => (
            <li key={`${index}-${idea.title}`} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-lg font-semibold leading-snug text-slate-900">{idea.title}</p>
              <p className="mt-1 text-sm text-slate-800">{idea.angle}</p>
              <p className="mt-2 text-sm text-slate-700">
                <span className="font-semibold">Why now:</span> {idea.why}
              </p>
              <p className="mt-2 text-sm text-slate-700">
                <span className="font-semibold">First line:</span> &ldquo;{idea.firstLine}&rdquo;
              </p>
              {idea.followsFrom ? (
                <p className="mt-1 text-sm text-slate-700">
                  <span className="font-semibold">Builds on:</span> {idea.followsFrom}
                </p>
              ) : null}
              {idea.watchNext ? (
                <p className="mt-1 text-sm text-slate-700">
                  <span className="font-semibold">Watch next:</span> {idea.watchNext}
                </p>
              ) : null}
              <IdeaEvidence evidence={idea.evidence} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip>{idea.playlist}</Chip>
                <Chip>For {idea.viewer === "landlord" ? "landlords" : "bookkeepers"}</Chip>
              </div>
              {filmed ? null : (
                <button
                  type="button"
                  onClick={() => use(index)}
                  disabled={busy}
                  className="mt-3 min-h-10 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {using === index ? "Saving…" : "Use this"}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {filmed ? (
        <p className="text-xs text-slate-500">This video is already filmed. Start a new video to use one of these ideas.</p>
      ) : planned ? (
        <p className="text-xs text-slate-500">Using this replaces your idea. Tap Plan it again to make a new plan.</p>
      ) : hasConcept && ideas.length === 0 ? (
        <p className="text-xs text-slate-500">This video already has an idea. Using a new one replaces it.</p>
      ) : null}
      <button
        type="button"
        onClick={ask}
        disabled={busy}
        className={`flex min-h-12 w-full items-center justify-center rounded-xl px-5 py-3 text-base font-semibold disabled:opacity-50 ${
          ideas.length ? "border border-slate-300 bg-white text-slate-800" : "bg-[#ff0000] text-white"
        }`}
      >
        {loading ? "Thinking…" : ideas.length ? "5 more" : "Give me ideas"}
      </button>
      {loading ? (
        <Waiting label="Johnny is looking at the show and thinking." hint="Usually under a minute." />
      ) : ideas.length === 0 ? (
        <p className="text-center text-xs text-slate-500">
          Johnny reads the show&apos;s goal and every video so far{hasDemand ? ", plus what people search for." : "."}
        </p>
      ) : null}
      {hasDemand ? null : (
        <Link
          href={`${base}?phase=map`}
          className="flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-slate-600 underline underline-offset-2"
        >
          Run Map first for search data <ChevronRight size={16} aria-hidden="true" />
        </Link>
      )}
      {error && !loading ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      <Link
        href={`${base}?phase=idea`}
        className="flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-slate-600 underline underline-offset-2"
      >
        I have my own idea <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
