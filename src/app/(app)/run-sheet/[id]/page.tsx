import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadRunItem } from "@/lib/run-sheet/load";
import { AGENT_LABEL, PRIORITY_LABEL, type RunItem } from "@/lib/run-sheet/build";
import { shortSopTitle, sopPathFor, trustOf } from "@/lib/run-sheet/kinds";
import { priorityTarget } from "@/lib/run-sheet/priority";
import { loadKinds, loadSop, loadSopIndex } from "@/lib/run-sheet/sops";
import { PriorityPicker } from "../PriorityPicker";
import { ClaudeStar } from "../ClaudeStar";
import { SopControls } from "../SopControls";
import { SopText } from "../SopText";
import { ChatPanel } from "../ChatPanel";
import { TaskControls } from "../TaskControls";

export const dynamic = "force-dynamic";

const SOURCE_LABEL: Record<RunItem["source"], string> = {
  task: "Task",
  duty: "Operations duty",
  offer: "Offer",
  invoice: "Unpaid invoice",
  isuzu: "Isuzu",
  agent: "Agent at work",
};

const STATE_LABEL: Record<RunItem["state"], string> = {
  blocked: "Waiting for your answer",
  overdue: "Overdue",
  due: "Due now",
  waiting: "Waiting",
  scheduled: "Later this month",
};

export default async function RunItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { brand, isPlatformOperator, session } = await requireStaffBrand();
  const { item } = await loadRunItem({ brand, isPlatformOperator, actorUserId: session.user.id, id });
  if (!item) notFound();
  const [kinds, sops] = await Promise.all([loadKinds(), loadSopIndex()]);
  const kindState = item.kind ? kinds.get(item.kind) : undefined;
  const sopPath = item.kind ? sopPathFor(item.kind, kindState) : null;
  const sop = sopPath ? await loadSop(sopPath) : null;
  const trust = item.kind ? trustOf(item.kind, kindState, sops) : "none";
  const target = priorityTarget(item);

  const rows: Array<[string, React.ReactNode]> = [
    ["What", SOURCE_LABEL[item.source]],
    ["For", item.who ?? "—"],
    [
      "Who does it",
      item.trusted
        ? "Trusted: the AI does it by the SOP"
        : `${item.owner === "you" ? "Needs you" : "Auto"}${item.ownerDetail ? ` · ${item.ownerDetail}` : ""}`,
    ],
    ["Due", item.dueOn ?? "No date"],
    ["State", STATE_LABEL[item.state]],
    ["Priority", PRIORITY_LABEL[item.priority]],
  ];
  if (item.agent) {
    rows.push([
      "Agent",
      <span key="agent" className="inline-flex items-center gap-2">
        {item.agent.status === "working" ? <ClaudeStar label="Working" /> : null}
        {AGENT_LABEL[item.agent.kind]} · {item.agent.name} · {item.agent.status} · pane {item.agent.paneId}
      </span>,
    ]);
  }

  if (item.sourceHref) {
    rows.push([
      "Open",
      <Link key="open" href={item.sourceHref} className="text-sky-700 underline">
        {item.source === "offer" ? "The offer" : item.source === "isuzu" ? "Details in the Isuzu tab" : "Operations"}
      </Link>,
    ]);
  }

  return (
    <div className="px-4 py-4 sm:p-8">
      <Link href="/run-sheet" className="text-sm text-slate-500 hover:text-slate-900">
        ← Run Sheet
      </Link>
      <h1 className="mt-2 text-lg font-semibold text-slate-900">{item.title}</h1>
      {/* The chat comes first (Tom, 2026-12-13: "all I want to see is a chat box"); the rest is folded. */}
      {isPlatformOperator ? (
        <div className="mt-4 flex h-[70vh] flex-col rounded-xl border border-slate-200 bg-white p-3">
          <ChatPanel itemId={item.id} />
        </div>
      ) : null}
      <details className="mt-4">
        <summary className="cursor-pointer px-1 text-sm text-slate-500 hover:text-slate-800">Details</summary>
        <dl className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-3 px-3 py-2">
              <dt className="w-28 shrink-0 text-slate-500">{label}</dt>
              <dd className="min-w-0 break-words text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
        {item.source === "task" && isPlatformOperator ? <TaskControls itemId={item.id} waiting={item.state === "waiting"} /> : null}
        {target ? (
          <PriorityPicker
            target={target}
            kind={item.kind}
            itemId={item.id}
            priority={item.priority}
            setBy={item.prioritySetBy}
            reason={item.priorityReason}
            perKind={item.source === "duty"}
            canEdit={isPlatformOperator}
          />
        ) : null}
        {item.kind ? (
          <>
            <h2 className="mt-6 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              How we do this{sop ? `: ${shortSopTitle(sop.title)}` : ""}
            </h2>
            <SopControls
              kind={item.kind}
              itemId={item.id}
              trust={trust}
              trustedAt={kindState?.trustedAt ? kindState.trustedAt.toISOString().slice(0, 10) : null}
              sop={sop ? { path: sop.path, sha: sop.sha } : null}
              options={[...sops].map(([path, s]) => ({ path, title: shortSopTitle(s.title) }))}
              canEdit={isPlatformOperator}
            />
            {sop ? (
              <article className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">
                  All Thing <code>{sop.path}</code> · synced {sop.syncedAt.toISOString().slice(0, 10)}
                </p>
                <SopText body={sop.body} />
              </article>
            ) : sopPath ? (
              <p className="mt-3 text-sm text-amber-800">
                Linked to <code>{sopPath}</code>, but that SOP has not synced to SWapp yet.
              </p>
            ) : null}
          </>
        ) : null}
        {item.detail ? (
          // Folded when there is an SOP to read first; open when the notes are all there is.
          <details open={!sop} className="mt-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-700">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Notes on this item
            </summary>
            <p className="whitespace-pre-wrap border-t border-slate-100 p-3">{item.detail}</p>
          </details>
        ) : null}
      </details>
    </div>
  );
}
