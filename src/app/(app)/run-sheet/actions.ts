"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { sopPathFor } from "@/lib/run-sheet/kinds";
import { isPriority } from "@/lib/run-sheet/build";
import { prisma } from "@/lib/prisma";
import { handBack, setTomPriority, validTarget } from "@/lib/run-sheet/priorityStore";
import { addTask, addTaskNote, finishTask, moveTask } from "@/lib/run-sheet/tasks";
import { messagesFor, openChat, sendMessage } from "@/lib/run-sheet/chat";
import { loadRunItem } from "@/lib/run-sheet/load";
import { loadKinds, loadSop, setKindSop, setKindTrust } from "@/lib/run-sheet/sops";

/** Trust and SOP links are Tom's call: platform operators only. */
async function operator() {
  const { session, isPlatformOperator } = await requireStaffBrandOrThrow();
  if (!isPlatformOperator) throw new Error("Only the firm owner can change this.");
  return session.user.email ?? session.user.id;
}

function validKind(kind: string) {
  if (!/^(duty|task|offer|invoice|isuzu):[A-Za-z0-9_.-]{1,80}$/.test(kind)) throw new Error("Unknown kind of item.");
}

/** Links a kind to an SOP ("" = no SOP). Changing the SOP drops trust. */
export async function linkSop(kind: string, sopPath: string, itemId: string) {
  const by = await operator();
  validKind(kind);
  if (sopPath && !(await loadSop(sopPath))) throw new Error("That SOP is not in SWapp yet.");
  await setKindSop(kind, sopPath, by);
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/**
 * Trust the SOP version Tom is looking at (`sha`), or take trust back. If the
 * SOP changed since his page loaded, refuse: he trusts what he read.
 */
export async function setTrust(kind: string, sha: string | null, itemId: string) {
  const by = await operator();
  validKind(kind);
  if (sha) {
    const path = sopPathFor(kind, (await loadKinds()).get(kind));
    const sop = path ? await loadSop(path) : null;
    if (!sop) throw new Error("This kind of item has no SOP to trust.");
    if (sop.sha !== sha) throw new Error("The SOP changed since this page loaded. Reload and read it again.");
    await setKindTrust(kind, { sha }, by);
  } else {
    await setKindTrust(kind, null, by);
  }
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/**
 * Tom puts an item (or, for duties, the kind) in a priority group; that locks it so the agent
 * leaves it alone. An empty priority hands it back to the agent (Tom, 2026-12-13).
 */
export async function setPriority(target: string, kind: string | null, priority: string, itemId: string) {
  const by = await operator();
  if (!validTarget(target)) throw new Error("Unknown item.");
  if (kind) validKind(kind);
  if (priority) {
    if (!isPriority(priority)) throw new Error("Unknown priority.");
    await setTomPriority(target, priority, by);
  } else {
    await handBack(target, kind);
  }
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/** A task added straight in the Run Sheet (tasks live in SWapp now; pipe is retired). */
export async function addTaskAction(input: { title: string; brandSlug: string; dueOn: string }) {
  const by = await operator();
  const brand = await prisma.brand.findFirst({ where: { slug: input.brandSlug, deletedAt: null }, select: { id: true, slug: true } });
  if (!brand) throw new Error("Pick a brand.");
  const task = await addTask({ title: input.title, brandId: brand.id, brandSlug: brand.slug, dueOn: input.dueOn || null, by });
  revalidatePath("/run-sheet");
  return { number: task.pipeId };
}

/** Done, Waiting, Back to to-do, or a note, on a task row ("task-<id>"). */
export async function taskAction(itemId: string, op: "done" | "waiting" | "todo" | "note", text = "") {
  const by = await operator();
  const match = itemId.match(/^task-([A-Za-z0-9]+)$/);
  if (!match) throw new Error("Not a task.");
  const taskId = match[1];
  if (op === "done") await finishTask(taskId, by);
  else if (op === "waiting" || op === "todo") await moveTask(taskId, op, by);
  else await addTaskNote(taskId, text, by);
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/** Opens (or starts) the chat with Claude about an item (Tom, 2026-12-13). */
export async function openChatAction(itemId: string) {
  await operator();
  const { brand, isPlatformOperator, session } = await requireStaffBrandOrThrow();
  const { item } = await loadRunItem({ brand, isPlatformOperator, actorUserId: session.user.id, id: itemId });
  if (!item) return { title: null, messages: await messagesFor(itemId) };
  return { title: item.title, messages: await openChat(itemId, item.title) };
}

export async function sendChatAction(itemId: string, text: string) {
  await operator();
  const { brand, isPlatformOperator, session } = await requireStaffBrandOrThrow();
  const { item } = await loadRunItem({ brand, isPlatformOperator, actorUserId: session.user.id, id: itemId });
  return sendMessage(itemId, item?.title ?? itemId, text);
}

export async function pollChatAction(itemId: string) {
  await operator();
  return messagesFor(itemId);
}
