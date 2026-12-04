"use server";

import { revalidatePath } from "next/cache";
import { requireAppBrand } from "@/lib/brands/staff";
import { bridgeView, loadBridge, setBridgeEnabled, type BridgeView } from "@/lib/operations/bridge";

/** What the top-bar bridge button shows (Tom, 2026-12-04: one tap while driving, not Settings > Bridge). */
export type BridgeChip = {
  enabled: boolean;
  state: BridgeView["state"];
  /** When ripley last saw a bridge message from ChatGPT (ISO), so Tom can tell whether "sent" arrived. */
  lastMessageAt: string | null;
};

function chip(view: BridgeView): BridgeChip {
  return { enabled: view.enabled, state: view.state, lastMessageAt: view.lastMessageAt?.toISOString() ?? null };
}

/** Null for anyone who is not a platform operator: the button only renders for Tom. */
export async function getBridgeChip(): Promise<BridgeChip | null> {
  const { isPlatformOperator } = await requireAppBrand();
  if (!isPlatformOperator) return null;
  return chip(bridgeView(await loadBridge()));
}

export async function setBridgeFromTopBar(enabled: boolean): Promise<BridgeChip> {
  const { session, isPlatformOperator } = await requireAppBrand();
  if (!isPlatformOperator) throw new Error("Unauthorized");
  await setBridgeEnabled(enabled, session.user.email ?? session.user.id);
  revalidatePath("/settings/bridge");
  return chip(bridgeView(await loadBridge()));
}
