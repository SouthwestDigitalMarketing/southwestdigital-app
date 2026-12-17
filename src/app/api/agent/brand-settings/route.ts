import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { AGENT_BRAND_SLUGS, agentChangeSchema } from "@/lib/platform/agent-settings";
import { applyAgentChange, readAgentSettings } from "@/lib/platform/agent-settings-store";

export const dynamic = "force-dynamic";

/**
 * The agents' door to our own brands' look-and-contact settings (Tom, 2026-12-17). Same trusted ripley-to-SWapp token as
 * `pipe` and the run sheet sync. GET ?brand=<slug> reads; POST {brand, set, reason, agent, dryRun?} changes and audits.
 * Only Lochside's own brands (AGENT_BRAND_SLUGS); never money, clients or logins.
 */
function denied(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (auth.ok) return null;
  return NextResponse.json({ error: auth.status === 503 ? "Pipe API is not configured." : "Unauthorized." }, { status: auth.status });
}

export async function GET(request: Request) {
  const blocked = denied(request);
  if (blocked) return blocked;
  const slug = new URL(request.url).searchParams.get("brand") ?? "";
  if (!(AGENT_BRAND_SLUGS as readonly string[]).includes(slug)) {
    return NextResponse.json({ error: `Brand must be one of: ${AGENT_BRAND_SLUGS.join(", ")}.` }, { status: 400 });
  }
  const settings = await readAgentSettings(slug);
  return settings ? NextResponse.json(settings) : NextResponse.json({ error: "That brand was not found." }, { status: 404 });
}

export async function POST(request: Request) {
  const blocked = denied(request);
  if (blocked) return blocked;
  if (!checkRateLimit("agent-brand-settings", 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const parsed = agentChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ") }, { status: 400 });
  }
  try {
    return NextResponse.json(await applyAgentChange(parsed.data));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save." }, { status: 400 });
  }
}
