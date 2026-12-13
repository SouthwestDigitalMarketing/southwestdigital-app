import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { saveReply, type ChatAction } from "@/lib/run-sheet/chat";
import { loadRunSheet } from "@/lib/run-sheet/load";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const OPS = new Set(["note", "done", "waiting", "todo", "priority"]);

/** Claude's reply to one of Tom's chat messages, with the changes to make to the item. Pipe token. */
export async function POST(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-chat-reply", 60, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const messageId = typeof body.messageId === "string" ? body.messageId : "";
  const reply = typeof body.reply === "string" ? body.reply.trim() : "";
  if (!messageId || !reply) return NextResponse.json({ error: "messageId and reply are required." }, { status: 400 });
  const actions = (Array.isArray(body.actions) ? body.actions : [])
    .filter((a): a is Record<string, unknown> => !!a && typeof a === "object" && OPS.has(String((a as Record<string, unknown>).op)))
    .slice(0, 5) as unknown as ChatAction[];
  const message = await prisma.runSheetMessage.findUnique({ where: { id: messageId }, select: { chat: { select: { itemId: true } } } });
  if (!message) return NextResponse.json({ error: "No such message." }, { status: 404 });
  const sheet = await loadRunSheet({ brand: { id: "", name: "", slug: "" }, isPlatformOperator: true, actorUserId: auth.actorUserId });
  const item = [...sheet.now, ...sheet.later.flatMap((day) => day.items)].find((i) => i.id === message.chat.itemId) ?? null;
  const done = await saveReply({
    messageId,
    reply,
    sessionId: typeof body.sessionId === "string" ? body.sessionId : null,
    actions,
    item,
    failed: body.failed === true,
  });
  return NextResponse.json({ ok: true, done });
}
