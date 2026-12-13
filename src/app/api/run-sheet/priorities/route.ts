import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { parseJudgments, saveJudgments } from "@/lib/run-sheet/priorityStore";

export const dynamic = "force-dynamic";

/** The prioritizing agent's calls (priority, one-line reason, fingerprint). Never overwrites Tom's. */
export async function POST(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-priorities", 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  let judgments;
  try {
    judgments = parseJudgments(await request.json());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Bad request." }, { status: 400 });
  }
  return NextResponse.json(await saveJudgments(judgments));
}
