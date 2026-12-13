import "server-only";

import { prisma } from "@/lib/prisma";
import { isPriority, type Priority } from "./build";

/** Item ids and duty kinds the Run Sheet hands out; anything else is refused. */
const TARGET = /^((task|offer|inv|isuzu)-[A-Za-z0-9_.-]{1,120}|duty:[A-Za-z0-9_.-]{1,80})$/;

export function validTarget(target: string): boolean {
  return TARGET.test(target);
}

/** Tom puts an item (or a duty kind) in a group. His choice locks it: the agent never changes it. */
export async function setTomPriority(target: string, priority: Priority, by: string) {
  const before = await prisma.runSheetPriority.findUnique({ where: { target }, select: { priority: true } });
  const moved = before?.priority !== priority;
  await prisma.runSheetPriority.upsert({
    where: { target },
    create: { target, priority, setBy: "tom", reason: `Set by ${by}.` },
    update: {
      priority,
      setBy: "tom",
      reason: `Set by ${by}.`,
      ...(moved ? { changedAt: new Date(), previous: before?.priority ?? null } : {}),
    },
  });
}

/**
 * Hand an item back to the agent: Tom's lock goes, and so does any older per-kind priority he set
 * from Sort, so the agent judges it on the next pass.
 */
export async function handBack(target: string, kind: string | null) {
  await prisma.$transaction([
    prisma.runSheetPriority.deleteMany({ where: { target, setBy: "tom" } }),
    ...(kind ? [prisma.runSheetKind.updateMany({ where: { key: kind }, data: { priority: null } })] : []),
  ]);
}

export type Judgment = { target: string; priority: string; reason: string; fingerprint: string };

export function parseJudgments(raw: unknown): Judgment[] {
  const list = (raw as { judgments?: unknown })?.judgments;
  if (!Array.isArray(list) || list.length > 500) throw new Error("judgments must be an array of at most 500.");
  return list.map((entry, index) => {
    const e = entry as Record<string, unknown>;
    const target = typeof e.target === "string" ? e.target : "";
    if (!validTarget(target)) throw new Error(`judgments[${index}].target is not a Run Sheet item.`);
    if (!isPriority(e.priority)) throw new Error(`judgments[${index}].priority must be urgent, high, normal or low.`);
    const reason = typeof e.reason === "string" ? e.reason.trim().slice(0, 300) : "";
    if (!reason) throw new Error(`judgments[${index}].reason is required.`);
    const fingerprint = typeof e.fingerprint === "string" ? e.fingerprint.slice(0, 64) : "";
    if (!fingerprint) throw new Error(`judgments[${index}].fingerprint is required.`);
    return { target, priority: e.priority, reason, fingerprint };
  });
}

/** Stores the agent's calls. Rows Tom set are skipped, whatever the agent says. */
export async function saveJudgments(judgments: Judgment[]) {
  const existing = new Map(
    (
      await prisma.runSheetPriority.findMany({
        where: { target: { in: judgments.map((j) => j.target) } },
        select: { target: true, priority: true, setBy: true },
      })
    ).map((r) => [r.target, r]),
  );
  const now = new Date();
  let changed = 0;
  let skipped = 0;
  for (const j of judgments) {
    const before = existing.get(j.target);
    if (before?.setBy === "tom") {
      skipped += 1;
      continue;
    }
    const moved = before ? before.priority !== j.priority : j.priority !== "normal";
    if (moved) changed += 1;
    await prisma.runSheetPriority.upsert({
      where: { target: j.target },
      create: {
        target: j.target,
        priority: j.priority,
        setBy: "agent",
        reason: j.reason,
        fingerprint: j.fingerprint,
        judgedAt: now,
        changedAt: now,
        previous: before?.priority ?? "normal",
      },
      update: {
        priority: j.priority,
        reason: j.reason,
        fingerprint: j.fingerprint,
        judgedAt: now,
        ...(moved ? { changedAt: now, previous: before?.priority ?? "normal" } : {}),
      },
    });
  }
  return { received: judgments.length, changed, skipped };
}
