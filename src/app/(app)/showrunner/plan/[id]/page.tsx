import { redirect } from "next/navigation";

/** A plan is a video on the phases page now (Tom, 2026-12-05); old Plan links land there. */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/showrunner/video/${encodeURIComponent(id)}`);
}
