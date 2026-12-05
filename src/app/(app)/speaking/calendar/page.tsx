import { redirect } from "next/navigation";

/** Calendar is the first Speaking tab now (Tom, 2026-12-05); old links land there. */
export default function SpeakingCalendarRedirect() {
  redirect("/speaking");
}
