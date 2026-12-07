import { Fragment } from "react";
import type { Books } from "@/lib/showrunner/episode";

type Card = { kind: "problem" | "beat" | "resolution"; label: string; real: string; extra?: string; books: string };

const STYLE = {
  problem: { card: "border-rose-200 bg-rose-50", label: "text-rose-700" },
  beat: { card: "border-slate-200 bg-white", label: "text-slate-500" },
  resolution: { card: "border-emerald-200 bg-emerald-50", label: "text-emerald-800" },
} as const;

/**
 * Problem → beats → resolution as equal cards (Tom, 2026-12-06): a column on phones, a row on desktop. With a metaphor
 * each card has an "In the books" half under the real-world one: the real estate bookkeeping parallel, and for a beat
 * the QuickBooks screen to show right after that real-world moment.
 */
export function PlanDiagram({ problem, steps, resolution, success, books }: {
  problem: string;
  steps: string[];
  resolution: string;
  success?: string;
  books?: Books;
}) {
  const cards: Card[] = [
    { kind: "problem", label: "Problem", real: problem, books: books?.problem ?? "" },
    ...steps.map((step, at): Card => ({ kind: "beat", label: `Beat ${at + 1}`, real: step, books: books?.beats[at] ?? "" })),
    {
      kind: "resolution",
      label: "Resolution",
      real: resolution,
      extra: success ? `Worked if ${success.replace(/^we'?ll know it worked if:?\s*/i, "")}` : undefined,
      books: books?.resolution ?? "",
    },
  ];
  const withBooks = cards.some((card) => card.books);
  return (
    <div className="flex flex-col items-stretch lg:flex-row">
      {cards.map((card, at) => (
        <Fragment key={`${card.kind}-${at}`}>
          {at > 0 ? <span aria-hidden="true" className="h-3 w-px self-center bg-slate-300 lg:h-px lg:w-4" /> : null}
          <div className={`flex flex-1 basis-0 flex-col overflow-hidden rounded-xl border ${STYLE[card.kind].card}`}>
            <div className="flex-1 p-3">
              <p className={`text-xs font-semibold uppercase tracking-wide ${STYLE[card.kind].label}`}>{card.label}</p>
              <p className={`mt-1 text-sm ${card.kind === "beat" ? "text-slate-800" : "font-semibold text-slate-900"}`}>{card.real}</p>
              {card.extra ? <p className="mt-1 text-xs text-slate-600">{card.extra}</p> : null}
            </div>
            {withBooks ? (
              <div className="border-t border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">In the books</p>
                <p className="mt-1 text-sm text-slate-700">{card.books || "–"}</p>
              </div>
            ) : null}
          </div>
        </Fragment>
      ))}
    </div>
  );
}
