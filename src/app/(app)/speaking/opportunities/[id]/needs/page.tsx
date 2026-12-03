import { NEEDS_FIELDS, readNeeds } from "@/lib/speaking/needs";
import { card, talkTime } from "../../../format";
import { loadOpportunity } from "../load";
import { Fact } from "../parts";

export const dynamic = "force-dynamic";

/**
 * Needs tab (Tom, 2026-12-03): what the group and its members need, filled in from the
 * recorded discovery call's transcript. Empty until that call has happened.
 */
export default async function NeedsTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row } = await loadOpportunity(id);
  const needs = readNeeds(row.needs);
  if (!Object.keys(needs).length) {
    return (
      <section className={card}>
        <h2 className="text-lg font-semibold">Call them first</h2>
        <p className="mt-1 text-slate-600">This fills in from the recorded call: who their members are, what they struggle with, which talks went well, what would help them, and how they book speakers.</p>
      </section>
    );
  }
  return (
    <section className={card}>
      <dl className="grid gap-4">{NEEDS_FIELDS.map((field) => <Fact key={field.key} label={field.label} value={needs[field.key]} />)}</dl>
      {row.needsUpdatedAt ? <p className="mt-4 text-xs text-slate-500">From {row.needsSource ?? "a call"} · {talkTime(row.needsUpdatedAt)}</p> : null}
    </section>
  );
}
