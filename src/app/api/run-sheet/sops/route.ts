import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { parseSopPayload, saveSops } from "@/lib/run-sheet/sops";

export const dynamic = "force-dynamic";

/**
 * ripley's scripts/sync-run-sheet-sops.mjs posts the All Thing's SOPs here, so
 * the Run Sheet can show them. Same shared token as `pipe` (ripley's
 * SWAPP_PIPE_TOKEN): it is already the trusted ripley-to-SWapp writer.
 */
export async function POST(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) {
    const message = auth.status === 503 ? "Pipe API is not configured." : "Unauthorized.";
    return NextResponse.json({ error: message }, { status: auth.status });
  }
  if (!checkRateLimit("run-sheet-sops", 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  let input;
  try {
    input = parseSopPayload(await request.json());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Bad request." }, { status: 400 });
  }
  return NextResponse.json(await saveSops(input));
}
