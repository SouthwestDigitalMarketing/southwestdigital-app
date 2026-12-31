import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { prisma } from "@/lib/prisma";
import { commEventSchema, listParties, markHandled, saveEvents } from "@/lib/run-sheet/commsWrite";
import { checkRateLimit } from "@/lib/simpleRateLimit";

export const dynamic = "force-dynamic";

/**
 * Client calls, texts, voicemails and emails for the Run Sheet (Tom, 2026-12-31). tools/comms-watch
 * on ripley sends them every five minutes; the Run Sheet shows each client who is waiting on a reply
 * as one Urgent row. Same token as the tasks API (ripley's SWAPP_PIPE_TOKEN).
 *
 *   GET  ?brand=bookkeeping-conroe            -> {parties: [{client, key, party, name}]}
 *   POST {brand, events: [...], drafts?: [...]}  -> {saved, removed}   (drafts = all of Drafts now)
 *   POST {op: "handled", brand, client, summary, by?}  -> {client}
 *
 * An event: {externalId, channel: call|voicemail|sms|email|draft, direction: in|out, status?, party, at, preview?, ref?}.
 */
async function guard(request: Request, brandSlug: string | null) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return { refused: NextResponse.json({ error: "Unauthorized." }, { status: auth.status }) };
  if (!checkRateLimit("run-sheet-comms", 60, 60_000).allowed) {
    return { refused: NextResponse.json({ error: "Too many requests." }, { status: 429 }) };
  }
  const slug = brandSlug?.trim() || "bookkeeping-conroe";
  const brand = await prisma.brand.findFirst({ where: { slug, deletedAt: null }, select: { id: true } });
  if (!brand) return { refused: NextResponse.json({ error: `Unknown brand ${slug}.` }, { status: 400 }) };
  return { context: { brandId: brand.id, actorUserId: auth.actorUserId } };
}

export async function GET(request: Request) {
  const { refused, context } = await guard(request, new URL(request.url).searchParams.get("brand"));
  if (refused) return refused;
  return NextResponse.json({ parties: await listParties(context) });
}

const saveSchema = z.object({
  events: z.array(commEventSchema).max(1000).default([]),
  drafts: z.array(commEventSchema.extend({ channel: z.literal("draft") })).max(500).optional(),
});

export async function POST(request: Request) {
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const { refused, context } = await guard(request, typeof body.brand === "string" ? body.brand : null);
  if (refused) return refused;
  if (body.op === "handled") {
    const asked = typeof body.client === "string" ? body.client.trim() : "";
    const summary = typeof body.summary === "string" ? body.summary.trim() : "";
    if (!asked || !summary) return NextResponse.json({ error: "Give the client and a summary of how they were answered." }, { status: 400 });
    const result = await markHandled(context, asked, summary, typeof body.by === "string" && body.by.trim() ? body.by.trim().slice(0, 60) : "an agent");
    return NextResponse.json(result, { status: "error" in result ? 404 : 200 });
  }
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the events." }, { status: 400 });
  return NextResponse.json(await saveEvents(context, parsed.data.events, parsed.data.drafts));
}
