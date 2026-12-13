"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { sopPathFor } from "@/lib/run-sheet/kinds";
import { isPriority } from "@/lib/run-sheet/build";
import { handBack, setTomPriority, validTarget } from "@/lib/run-sheet/priorityStore";
import { loadKinds, loadSop, setKindSop, setKindTrust } from "@/lib/run-sheet/sops";

/** Trust and SOP links are Tom's call: platform operators only. */
async function operator() {
  const { session, isPlatformOperator } = await requireStaffBrandOrThrow();
  if (!isPlatformOperator) throw new Error("Only the firm owner can change this.");
  return session.user.email ?? session.user.id;
}

function validKind(kind: string) {
  if (!/^(duty|task|offer|invoice|isuzu):[A-Za-z0-9_.-]{1,80}$/.test(kind)) throw new Error("Unknown kind of item.");
}

/** Links a kind to an SOP ("" = no SOP). Changing the SOP drops trust. */
export async function linkSop(kind: string, sopPath: string, itemId: string) {
  const by = await operator();
  validKind(kind);
  if (sopPath && !(await loadSop(sopPath))) throw new Error("That SOP is not in SWapp yet.");
  await setKindSop(kind, sopPath, by);
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/**
 * Trust the SOP version Tom is looking at (`sha`), or take trust back. If the
 * SOP changed since his page loaded, refuse: he trusts what he read.
 */
export async function setTrust(kind: string, sha: string | null, itemId: string) {
  const by = await operator();
  validKind(kind);
  if (sha) {
    const path = sopPathFor(kind, (await loadKinds()).get(kind));
    const sop = path ? await loadSop(path) : null;
    if (!sop) throw new Error("This kind of item has no SOP to trust.");
    if (sop.sha !== sha) throw new Error("The SOP changed since this page loaded. Reload and read it again.");
    await setKindTrust(kind, { sha }, by);
  } else {
    await setKindTrust(kind, null, by);
  }
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}

/**
 * Tom puts an item (or, for duties, the kind) in a priority group; that locks it so the agent
 * leaves it alone. An empty priority hands it back to the agent (Tom, 2026-12-13).
 */
export async function setPriority(target: string, kind: string | null, priority: string, itemId: string) {
  const by = await operator();
  if (!validTarget(target)) throw new Error("Unknown item.");
  if (kind) validKind(kind);
  if (priority) {
    if (!isPriority(priority)) throw new Error("Unknown priority.");
    await setTomPriority(target, priority, by);
  } else {
    await handBack(target, kind);
  }
  revalidatePath("/run-sheet");
  revalidatePath(`/run-sheet/${itemId}`);
}
