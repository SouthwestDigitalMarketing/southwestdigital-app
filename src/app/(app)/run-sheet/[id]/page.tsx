import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadRunItem } from "@/lib/run-sheet/load";
import { AGENT_LABEL, type RunItem } from "@/lib/run-sheet/build";
import { AgentSpinner } from "../AgentSpinner";
import { AutoRefresh } from "../AutoRefresh";

export const dynamic = "force-dynamic";

const SOURCE_LABEL: Record<RunItem["source"], string> = {
  task: "Front Desk task (pipe)",
  duty: "Operations duty",
  offer: "Offer",
  invoice: "Unpaid invoice",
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
  const { brand, isPlatformOperator } = await requireStaffBrand();
  const { item } = await loadRunItem({ brand, isPlatformOperator, id });
  if (!item) notFound();

  const rows: Array<[string, React.ReactNode]> = [
    ["What", SOURCE_LABEL[item.source]],
    ["For", item.who ?? "—"],
    ["Who does it", `${item.owner === "you" ? "Needs you" : "Auto"}${item.ownerDetail ? ` · ${item.ownerDetail}` : ""}`],
    ["Due", item.dueOn ?? "No date"],
    ["State", STATE_LABEL[item.state]],
  ];
  if (item.agent) {
    rows.push([
      "Agent",
      <span key="agent" className="inline-flex items-center gap-2">
        <AgentSpinner agent={item.agent} />
        {AGENT_LABEL[item.agent.kind]} · {item.agent.name} · {item.agent.status} · pane {item.agent.paneId}
      </span>,
    ]);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 sm:p-8">
      <AutoRefresh seconds={8} />
      <Link href="/run-sheet" className="text-sm text-slate-500 hover:text-slate-900">
        ← Run Sheet
      </Link>
      <h1 className="mt-2 text-lg font-semibold text-slate-900">{item.title}</h1>
      <dl className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3 px-3 py-2">
            <dt className="w-28 shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 break-words text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {item.detail ? (
        <p className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          {item.detail}
        </p>
      ) : null}
    </div>
  );
}
