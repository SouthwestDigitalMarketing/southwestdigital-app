import { redirect } from "next/navigation";

/** Journeys left the tab bar (Tom, 2026-12-06): each video picks its storyline on its Hero's journey tab. */
export default function JourneysPage() {
  redirect("/showrunner/editor");
}
