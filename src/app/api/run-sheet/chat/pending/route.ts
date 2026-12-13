import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { pendingMessages } from "@/lib/run-sheet/chat";
import { loadRunSheet } from "@/lib/run-sheet/load";
import { checkRateLimit } from "@/lib/simpleRateLimit";

export const dynamic = "force-dynamic";

/**
 * For ripley's chat worker: Tom's unanswered Run Sheet chat messages, each with the item as the
 * Run Sheet sees it now (null once it has left the sheet). Pipe token.
 */
export async function GET(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-chat-pending", 60, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const pending = await pendingMessages();
  if (pending.length === 0) return NextResponse.json({ today: null, pending: [] });
  const sheet = await loadRunSheet({ brand: { id: "", name: "", slug: "" }, isPlatformOperator: true, actorUserId: auth.actorUserId });
  const items = new Map([...sheet.now, ...sheet.later.flatMap((day) => day.items)].map((item) => [item.id, item]));
  return NextResponse.json({
    today: sheet.today,
    pending: pending.map((m) => {
      const item = items.get(m.chat.itemId) ?? null;
      return {
        messageId: m.id,
        chatId: m.chat.id,
        itemId: m.chat.itemId,
        title: m.chat.title,
        sessionId: m.chat.sessionId,
        body: m.body,
        item: item && {
          title: item.title,
          kind: item.source,
          for: item.who,
          state: item.state,
          whoDoesIt: item.owner === "you" ? "Tom" : (item.ownerDetail ?? "an agent"),
          due: item.dueOn,
          priority: item.priority,
          priorityWhy: item.priorityReason,
          sop: item.sop?.title ?? null,
          notes: item.detail ? item.detail.slice(0, 8000) : null,
          isTask: item.source === "task",
        },
      };
    }),
  });
}
