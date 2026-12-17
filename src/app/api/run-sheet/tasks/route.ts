import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { prisma } from "@/lib/prisma";
import { firmDateKey } from "@/lib/operations/schedule";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import {
  addTask,
  addTaskNote,
  finishTask,
  listTasks,
  moveTask,
  setInstructions,
  taskIdForNumber,
} from "@/lib/run-sheet/tasks";

export const dynamic = "force-dynamic";

/**
 * Tasks for scripts and agents, now that `pipe task` is retired (Tom, 2026-12-13). Same rows the
 * Run Sheet shows. Same token as the old pipe API (ripley's SWAPP_PIPE_TOKEN).
 *
 *   GET  ?stage=todo|waiting|blocked|big3|archived  &q=words  &number=28
 *   POST {op:"add", title, brand, due?, instructions?, owner?, agent?, tags?, by?}  -> {number}
 *   POST {op:"note", number, text, by?} | {op:"instructions", number, text, by?}
 *        {op:"move", number, stage:"todo"|"waiting", by?} | {op:"done", number, by?}
 *
 * due: "YYYY-MM-DD" or "today".
 */
function guard(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-tasks", 120, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  return null;
}

export async function GET(request: Request) {
  const refused = guard(request);
  if (refused) return refused;
  const url = new URL(request.url);
  const tasks = await listTasks({
    stage: url.searchParams.get("stage")?.trim() || undefined,
    query: url.searchParams.get("q")?.trim() || undefined,
    number: url.searchParams.get("number")?.trim() || undefined,
    notes: url.searchParams.get("number") ? 50 : 3,
  });
  return NextResponse.json({ tasks });
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function POST(request: Request) {
  const refused = guard(request);
  if (refused) return refused;
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const by = text(body.by, 60) || "an agent";
  try {
    if (body.op === "add") {
      const slug = text(body.brand, 80) || "personal";
      const brand = await prisma.brand.findFirst({ where: { slug, deletedAt: null }, select: { id: true, slug: true } });
      if (!brand) return NextResponse.json({ error: `Unknown brand ${slug}.` }, { status: 400 });
      const dueRaw = text(body.due, 10);
      const due = dueRaw === "today" ? firmDateKey(new Date()) : dueRaw || null;
      const agent = text(body.agent, 60);
      const task = await addTask({
        title: text(body.title, 300),
        brandId: brand.id,
        brandSlug: brand.slug,
        dueOn: due,
        by,
        instructions: text(body.instructions, 20000) || null,
        owner: agent ? { name: agent, kind: "agent" } : { name: text(body.owner, 60) || "Tom", kind: "person" },
        tags: Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === "string") : [],
      });
      return NextResponse.json({ number: task.pipeId }, { status: 201 });
    }
    const number = text(body.number, 12).replace(/^#/, "");
    const taskId = number ? await taskIdForNumber(number) : null;
    if (!taskId) return NextResponse.json({ error: `No task #${number}.` }, { status: 404 });
    if (body.op === "note") await addTaskNote(taskId, text(body.text, 5000), by);
    else if (body.op === "instructions") await setInstructions(taskId, text(body.text, 20000), by);
    else if (body.op === "done") await finishTask(taskId, by);
    else if (body.op === "move" && (body.stage === "todo" || body.stage === "waiting")) await moveTask(taskId, body.stage, by);
    else return NextResponse.json({ error: "op must be add, note, instructions, move (todo|waiting) or done." }, { status: 400 });
    return NextResponse.json({ ok: true, number });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed." }, { status: 400 });
  }
}
