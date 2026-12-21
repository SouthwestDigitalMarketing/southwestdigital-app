import { NextResponse } from "next/server";
import { authenticatePipeRequest } from "@/lib/pipe/contacts";
import { prisma } from "@/lib/prisma";
import { listSheet, matchClient } from "@/lib/run-sheet/clientList";
import { clientNames, loadRunSheet } from "@/lib/run-sheet/load";
import { checkRateLimit } from "@/lib/simpleRateLimit";

export const dynamic = "force-dynamic";

/**
 * One client's Run Sheet (?client=<workspace, folder or client name>), or the Everything else pane
 * when no client is given. Read-only; scripts/runsheet.mjs reports through /api/operations/evidence
 * and /api/run-sheet/tasks. Same token as the task API.
 */
export async function GET(request: Request) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized." }, { status: auth.status });
  if (!checkRateLimit("run-sheet-list", 60, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const asked = new URL(request.url).searchParams.get("client")?.trim().slice(0, 200) ?? "";
  let client: { name: string; key: string | null; stage: string | null } | null = null;
  if (asked) {
    const brands = await prisma.brand.findMany({ where: { deletedAt: null }, select: { id: true } });
    const brandIds = brands.map((b) => b.id);
    const match = matchClient(asked, await clientNames(brandIds));
    if (!("name" in match)) {
      const error = match.matches.length
        ? `"${asked}" could be: ${match.matches.join(", ")}. Use the full name.`
        : `No client on the Run Sheet matches "${asked}".`;
      return NextResponse.json({ error, matches: match.matches }, { status: 404 });
    }
    const roster = await prisma.operationsClient.findFirst({
      where: { brandId: { in: brandIds }, name: match.name, active: true },
      select: { key: true, stage: true },
    });
    client = { name: match.name, key: roster?.key ?? null, stage: roster?.stage ?? null };
  }
  const sheet = await loadRunSheet({
    brand: { id: "", name: "", slug: "" },
    isPlatformOperator: true,
    actorUserId: auth.actorUserId,
  });
  return NextResponse.json({ today: sheet.today, client, ...listSheet(sheet, client?.name ?? null) });
}
