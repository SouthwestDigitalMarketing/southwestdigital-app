import { redirect } from "next/navigation";

/** Moved to the Journeys tab (Tom, 2026-12-06). */
export default function StartPage() {
  redirect("/showrunner/journeys");
}
