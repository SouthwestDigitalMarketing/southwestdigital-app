import { redirect } from "next/navigation";

/** The list moved to /speaking (Tom, 2026-12-03); old links land on the funnel. */
export default function SpeakingOpportunitiesPage() {
  redirect("/speaking");
}
