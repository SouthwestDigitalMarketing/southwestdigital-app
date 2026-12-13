import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { loadPriorityRows, loadRunSheet } from "@/lib/run-sheet/load";
import { fingerprint, needsJudging, priorityTarget } from "@/lib/run-sheet/priority";

export const dynamic = "force-dynamic";

/**
 * For ripley's prioritizing agent (scripts/run-sheet-prioritize.mjs): the Run Sheet items it
 * should look at now (changed since it last judged them, or all of them with ?full=1), never the
 * ones Tom set, plus every item's title and priority as context. Same token as `pipe`.
 */
export async function GET(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-judge", 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const full = new URL(request.url).searchParams.get("full") === "1";
  const [sheet, rows] = await Promise.all([
    // The agent sees what Tom sees: every brand.
    loadRunSheet({ brand: { id: "", name: "", slug: "" }, isPlatformOperator: true, actorUserId: auth.actorUserId }),
    loadPriorityRows(),
  ]);
  const all = [...sheet.now, ...sheet.later.flatMap((day) => day.items)];
  const seen = new Set<string>();
  const judge = [];
  for (const item of all) {
    const target = priorityTarget(item);
    // Duties share a target across rows (one per state); judge each target once.
    if (!target || seen.has(target)) continue;
    seen.add(target);
    if (!needsJudging(item, rows.get(target), sheet.today, full)) continue;
    judge.push({
      target,
      fingerprint: fingerprint(item, sheet.today),
      title: item.title,
      who: item.who,
      source: item.source,
      state: item.state,
      owner: item.owner,
      ownerDetail: item.ownerDetail,
      dueOn: item.dueOn,
      since: item.since,
      sop: item.sop?.title ?? null,
      notes: item.detail ? item.detail.slice(0, 1500) : null,
      current: { priority: item.priority, setBy: item.prioritySetBy, reason: item.priorityReason },
    });
  }
  return NextResponse.json({
    today: sheet.today,
    full,
    judge,
    context: all
      .filter((item) => priorityTarget(item))
      .map((item) => ({ title: item.title, who: item.who, dueOn: item.dueOn, priority: item.priority, setBy: item.prioritySetBy })),
  });
}
