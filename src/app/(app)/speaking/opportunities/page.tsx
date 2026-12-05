import { redirect } from "next/navigation";

/** The list is the Funnel tab (Tom, 2026-12-05); old links land there. */
export default function SpeakingOpportunitiesPage() {
  redirect("/speaking/funnel");
}
