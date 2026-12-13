import "server-only";

import { prisma } from "@/lib/prisma";
import type { KindState, SopIndex } from "./kinds";

/**
 * SOPs and trust for the Run Sheet. SOP text is mirrored from the All Thing by
 * scripts/sync-run-sheet-sops.mjs (POST /api/run-sheet/sops); trust is set by
 * Tom on an item's page. Both tables are platform-level and only a platform
 * operator writes them.
 */

export type SopInput = { path: string; title: string; summary: string | null; body: string; sha: string };

const PATH = /^sops\/[a-z0-9][a-z0-9._-]*\.md$/;

/** Validates the sync payload; throws with a plain message on the first bad entry. */
export function parseSopPayload(raw: unknown): { sops: SopInput[]; complete: boolean } {
  const body = raw as { sops?: unknown; complete?: unknown };
  if (!body || !Array.isArray(body.sops)) throw new Error("sops must be an array.");
  if (body.sops.length > 500) throw new Error("Too many SOPs.");
  const sops = body.sops.map((entry, index) => {
    const e = entry as Record<string, unknown>;
    const path = typeof e.path === "string" ? e.path.trim() : "";
    if (!PATH.test(path)) throw new Error(`sops[${index}].path must look like sops/sop-name.md.`);
    const title = typeof e.title === "string" ? e.title.trim().slice(0, 300) : "";
    if (!title) throw new Error(`sops[${index}].title is required.`);
    const text = typeof e.body === "string" ? e.body : "";
    if (text.length > 200_000) throw new Error(`sops[${index}].body is too long.`);
    const sha = typeof e.sha === "string" ? e.sha.trim().slice(0, 80) : "";
    if (!sha) throw new Error(`sops[${index}].sha is required.`);
    const summary = typeof e.summary === "string" && e.summary.trim() ? e.summary.trim().slice(0, 1000) : null;
    return { path, title, summary, body: text, sha };
  });
  return { sops, complete: body.complete === true };
}

/** Upserts the SOPs; with `complete`, removes ones no longer in the vault. */
export async function saveSops(input: { sops: SopInput[]; complete: boolean }) {
  return prisma.$transaction(async (tx) => {
    const existing = new Map(
      (await tx.runSheetSop.findMany({ select: { path: true, sha: true } })).map((s) => [s.path, s.sha]),
    );
    let changed = 0;
    for (const sop of input.sops) {
      if (existing.get(sop.path) === sop.sha) continue;
      await tx.runSheetSop.upsert({ where: { path: sop.path }, create: sop, update: sop });
      changed += 1;
    }
    let removed = 0;
    if (input.complete) {
      const keep = new Set(input.sops.map((s) => s.path));
      const gone = [...existing.keys()].filter((path) => !keep.has(path));
      if (gone.length) removed = (await tx.runSheetSop.deleteMany({ where: { path: { in: gone } } })).count;
    }
    return { received: input.sops.length, changed, removed };
  });
}

export async function loadSopIndex(): Promise<SopIndex> {
  const rows = await prisma.runSheetSop.findMany({ select: { path: true, title: true, sha: true }, orderBy: { title: "asc" } });
  return new Map(rows.map((r) => [r.path, { title: r.title, sha: r.sha }]));
}

export async function loadSop(path: string) {
  return prisma.runSheetSop.findUnique({ where: { path } });
}

export async function loadKinds(): Promise<Map<string, KindState>> {
  const rows = await prisma.runSheetKind.findMany({
    select: { key: true, sopPath: true, trust: true, trustedAt: true, trustedBy: true, trustedSha: true, priority: true },
  });
  return new Map(rows.map((r) => [r.key, r]));
}

export async function setKindSop(key: string, sopPath: string | null, by: string) {
  // Changing the SOP drops trust: Tom trusted the old instructions, not these.
  await prisma.runSheetKind.upsert({
    where: { key },
    create: { key, sopPath, updatedBy: by },
    update: { sopPath, trust: "manual", trustedAt: null, trustedBy: null, trustedSha: null, updatedBy: by },
  });
}

/** Trust records the SOP version Tom read (`sha`); see trustOf. */
export async function setKindTrust(key: string, trusted: { sha: string } | null, by: string) {
  const fields = trusted
    ? { trust: "trusted", trustedAt: new Date(), trustedBy: by, trustedSha: trusted.sha, updatedBy: by }
    : { trust: "manual", trustedAt: null, trustedBy: null, trustedSha: null, updatedBy: by };
  await prisma.runSheetKind.upsert({ where: { key }, create: { key, ...fields }, update: fields });
}

/** Tom's priority group for a kind; null puts it back to the default. */
export async function setKindPriority(key: string, priority: string | null, by: string) {
  await prisma.runSheetKind.upsert({
    where: { key },
    create: { key, priority, updatedBy: by },
    update: { priority, updatedBy: by },
  });
}
