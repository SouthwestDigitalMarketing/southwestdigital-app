import "server-only";

import { prisma } from "@/lib/prisma";
import { isPriority, PRIORITY_LABEL, type RunItem } from "./build";
import { priorityTarget } from "./priority";
import { setTomPriority } from "./priorityStore";
import { addTaskNote, finishTask, moveTask } from "./tasks";

/**
 * Chats with Claude about Run Sheet items (Tom, 2026-12-13). SWapp keeps the conversation; ripley's
 * worker (scripts/run-sheet-chat-worker.mjs) answers Tom's pending messages with Claude and posts
 * the reply back, with any changes Claude made to the item. A new chat starts with a hidden
 * "status" request so Claude opens with a terse summary.
 */

export const STATUS_REQUEST = "__status__";

export type ChatMessage = {
  id: string;
  role: "tom" | "claude";
  body: string;
  status: string;
  actions: string[];
  at: string;
};

function present(row: { id: string; role: string; body: string; status: string; actions: unknown; createdAt: Date }): ChatMessage {
  const actions = Array.isArray(row.actions) ? row.actions.filter((a): a is string => typeof a === "string") : [];
  return { id: row.id, role: row.role === "claude" ? "claude" : "tom", body: row.body, status: row.status, actions, at: row.createdAt.toISOString() };
}

/** The item's chat, started (with the status request) the first time it is opened. */
export async function openChat(itemId: string, title: string): Promise<ChatMessage[]> {
  const chat = await prisma.runSheetChat.upsert({
    where: { itemId },
    create: { itemId, title, messages: { create: { role: "tom", body: STATUS_REQUEST, status: "pending" } } },
    update: {},
    select: { id: true },
  });
  return listMessages(chat.id);
}

export async function messagesFor(itemId: string): Promise<ChatMessage[]> {
  const chat = await prisma.runSheetChat.findUnique({ where: { itemId }, select: { id: true } });
  return chat ? listMessages(chat.id) : [];
}

async function listMessages(chatId: string): Promise<ChatMessage[]> {
  const rows = await prisma.runSheetMessage.findMany({ where: { chatId }, orderBy: { createdAt: "asc" } });
  return rows.map(present);
}

export async function sendMessage(itemId: string, title: string, body: string): Promise<ChatMessage[]> {
  const text = body.trim().slice(0, 8000);
  if (!text) throw new Error("Write something first.");
  const chat = await prisma.runSheetChat.upsert({ where: { itemId }, create: { itemId, title }, update: {}, select: { id: true } });
  await prisma.runSheetMessage.create({ data: { chatId: chat.id, role: "tom", body: text, status: "pending" } });
  return listMessages(chat.id);
}

/** Tom's unanswered messages, oldest first, one per chat (a chat answers in order). */
export async function pendingMessages(limit = 5) {
  const rows = await prisma.runSheetMessage.findMany({
    where: { status: "pending", role: "tom" },
    orderBy: { createdAt: "asc" },
    take: 50,
    include: { chat: { select: { id: true, itemId: true, title: true, sessionId: true } } },
  });
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.chatId) ? false : (seen.add(r.chatId), true))).slice(0, limit);
}

/** What Claude may change on an item with a reply. Anything else is ignored. */
export type ChatAction =
  | { op: "note"; text: string }
  | { op: "done" }
  | { op: "waiting" }
  | { op: "todo" }
  | { op: "priority"; priority: string };

/**
 * Stores Claude's reply and applies its changes to the item. Task changes only apply to tasks;
 * priority applies to anything with a priority. Returns plain-words lines of what changed.
 */
export async function saveReply(input: {
  messageId: string;
  reply: string;
  sessionId: string | null;
  actions: ChatAction[];
  item: RunItem | null;
  failed?: boolean;
}): Promise<string[]> {
  const message = await prisma.runSheetMessage.findUnique({ where: { id: input.messageId }, select: { chatId: true, status: true } });
  if (!message || message.status !== "pending") return [];
  const done: string[] = [];
  const item = input.item;
  const taskId = item?.source === "task" ? item.id.replace(/^task-/, "") : null;
  for (const action of input.failed ? [] : input.actions) {
    try {
      if (action.op === "note" && taskId && action.text?.trim()) {
        await addTaskNote(taskId, action.text, "Claude (Run Sheet chat)");
        done.push(`Added a note: ${action.text.trim().slice(0, 120)}`);
      } else if (action.op === "done" && taskId) {
        await finishTask(taskId, "Claude (Run Sheet chat), on Tom's word");
        done.push("Marked done");
      } else if ((action.op === "waiting" || action.op === "todo") && taskId) {
        await moveTask(taskId, action.op, "Claude (Run Sheet chat)");
        done.push(action.op === "waiting" ? "Moved to waiting" : "Moved back to to-do");
      } else if (action.op === "priority" && item && isPriority(action.priority)) {
        const target = priorityTarget(item);
        if (target) {
          await setTomPriority(target, action.priority, "Tom (via Claude in the Run Sheet chat)");
          done.push(`Priority set to ${PRIORITY_LABEL[action.priority]}`);
        }
      }
    } catch (error) {
      done.push(`Could not ${action.op}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }
  await prisma.$transaction([
    prisma.runSheetMessage.update({ where: { id: input.messageId }, data: { status: input.failed ? "error" : "answered" } }),
    prisma.runSheetMessage.create({
      data: { chatId: message.chatId, role: "claude", body: input.reply.slice(0, 20000), actions: done.length ? done : undefined },
    }),
    ...(input.sessionId ? [prisma.runSheetChat.update({ where: { id: message.chatId }, data: { sessionId: input.sessionId } })] : []),
  ]);
  return done;
}
