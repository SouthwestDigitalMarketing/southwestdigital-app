import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { PANES, PANE_TAG, type Pane } from "./panes";

/**
 * Tasks live in SWapp now (Tom, 2026-12-13: decommission `pipe`, "we're going to be using the
 * swapp"). The rows are the same PipeTask rows pipe used to send; the Run Sheet adds, moves, notes
 * and finishes them itself. Numbers carry on from pipe's (#29 follows #28) so old references hold.
 * Finishing matches what `pipe task complete` did: archived, tagged "completed", closed now.
 */

export const TASK_STAGES = ["todo", "waiting"] as const;
export type TaskStage = (typeof TASK_STAGES)[number];

/** The next task number after every one pipe or SWapp has used. */
async function nextNumber(): Promise<string> {
  const rows = await prisma.pipeTask.findMany({ select: { pipeId: true } });
  const highest = rows.reduce((max, r) => (/^\d+$/.test(r.pipeId) ? Math.max(max, Number(r.pipeId)) : max), 0);
  return String(highest + 1);
}

export async function addTask(input: {
  title: string;
  brandId: string;
  brandSlug: string;
  dueOn: string | null;
  by: string;
  instructions?: string | null;
  /** Who does it; Tom unless an agent is named (an agent owner makes the row Auto). */
  owner?: { name: string; kind: "person" | "agent" };
  tags?: string[];
}) {
  const title = input.title.trim().slice(0, 300);
  if (!title) throw new Error("Give the task a title.");
  if (input.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueOn)) throw new Error("Due date must be a date.");
  const tags = [...new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter((t) => /^[a-z0-9][a-z0-9-]{0,40}$/.test(t)))];
  // Retry once if another writer took the same number in between.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.pipeTask.create({
        data: {
          brandId: input.brandId,
          pipeId: await nextNumber(),
          title,
          instructions: input.instructions?.trim().slice(0, 20000) || null,
          stage: "todo",
          taskBrand: input.brandSlug,
          ownerName: input.owner?.name ?? "Tom",
          ownerKind: input.owner?.kind ?? "person",
          nextDue: input.dueOn,
          notes: { create: { pipeNoteId: randomUUID(), body: `Added by ${input.by}.`, notedAt: new Date() } },
          ...(tags.length ? { tags: { create: tags.map((label) => ({ label })) } } : {}),
        },
        select: { id: true, pipeId: true },
      });
    } catch (error) {
      if (attempt === 1 || !(error instanceof Error) || !error.message.includes("Unique constraint")) throw error;
    }
  }
  throw new Error("Could not number the task.");
}

async function note(taskId: string, body: string) {
  await prisma.pipeTaskNote.create({ data: { taskId, pipeNoteId: randomUUID(), body, notedAt: new Date() } });
}

export async function moveTask(taskId: string, stage: TaskStage, by: string) {
  const task = await prisma.pipeTask.update({ where: { id: taskId }, data: { stage }, select: { id: true } });
  await note(task.id, `${stage === "waiting" ? "Waiting" : "Back to to-do"} (${by}).`);
}

/** Tom's word on which pane a task belongs in; it overrules the guess from the title. */
export async function setPane(taskId: string, pane: Pane) {
  await prisma.$transaction([
    prisma.pipeTaskTag.deleteMany({ where: { taskId, label: { in: PANES.map((p) => PANE_TAG[p]) } } }),
    prisma.pipeTaskTag.create({ data: { taskId, label: PANE_TAG[pane] } }),
  ]);
}

export async function finishTask(taskId: string, by: string) {
  await prisma.$transaction(async (tx) => {
    await tx.pipeTask.update({ where: { id: taskId }, data: { stage: "archived", closedAt: new Date() } });
    await tx.pipeTaskTag.createMany({ data: [{ taskId, label: "completed" }], skipDuplicates: true });
    await tx.pipeTaskNote.create({ data: { taskId, pipeNoteId: randomUUID(), body: `Done (${by}).`, notedAt: new Date() } });
  });
}

export async function addTaskNote(taskId: string, body: string, by: string) {
  const text = body.trim().slice(0, 5000);
  if (!text) throw new Error("Write the note first.");
  await note(taskId, `${text} (${by})`);
}

export async function setInstructions(taskId: string, text: string, by: string) {
  await prisma.pipeTask.update({ where: { id: taskId }, data: { instructions: text.trim().slice(0, 20000) || null } });
  await note(taskId, `Instructions updated (${by}).`);
}

/** A task's SWapp id from its number (#28), for callers that only know the number. */
export async function taskIdForNumber(number: string): Promise<string | null> {
  const row = await prisma.pipeTask.findUnique({ where: { pipeId: number }, select: { id: true } });
  return row?.id ?? null;
}

export type TaskView = {
  number: string;
  title: string;
  stage: string;
  brand: string;
  owner: string | null;
  due: string | null;
  instructions: string | null;
  tags: string[];
  notes: Array<{ at: string; body: string }>;
};

export async function listTasks(args: { stage?: string; query?: string; number?: string; notes?: number }): Promise<TaskView[]> {
  const rows = await prisma.pipeTask.findMany({
    where: {
      ...(args.number ? { pipeId: args.number } : {}),
      // One task by number is shown whatever its stage; a list hides finished ones unless asked.
      ...(args.stage ? { stage: args.stage } : args.number ? {} : { stage: { not: "archived" } }),
      ...(args.query ? { title: { contains: args.query, mode: "insensitive" as const } } : {}),
    },
    include: {
      tags: { select: { label: true } },
      notes: { orderBy: { notedAt: "desc" }, take: args.notes ?? 3, select: { notedAt: true, body: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 300,
  });
  return rows.map((r) => ({
    number: r.pipeId,
    title: r.title,
    stage: r.stage,
    brand: r.taskBrand,
    owner: r.ownerName,
    due: r.nextDue,
    instructions: r.instructions,
    tags: r.tags.map((t) => t.label),
    notes: r.notes.map((n) => ({ at: n.notedAt.toISOString(), body: n.body })),
  }));
}
