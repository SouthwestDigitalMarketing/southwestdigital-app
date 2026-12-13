import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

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

export async function addTask(input: { title: string; brandId: string; brandSlug: string; dueOn: string | null; by: string }) {
  const title = input.title.trim().slice(0, 300);
  if (!title) throw new Error("Give the task a title.");
  if (input.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueOn)) throw new Error("Due date must be a date.");
  // Retry once if another writer took the same number in between.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.pipeTask.create({
        data: {
          brandId: input.brandId,
          pipeId: await nextNumber(),
          title,
          stage: "todo",
          taskBrand: input.brandSlug,
          ownerName: "Tom",
          ownerKind: "person",
          nextDue: input.dueOn,
          notes: { create: { pipeNoteId: randomUUID(), body: `Added in the Run Sheet by ${input.by}.`, notedAt: new Date() } },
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
