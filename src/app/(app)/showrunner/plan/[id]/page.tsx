import { redirect } from "next/navigation";

/** A plan opens on New video's Plan step (Tom, 2026-12-03); the episode page's Plan link still lands here. */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/showrunner/new?plan=${encodeURIComponent(id)}`);
}
