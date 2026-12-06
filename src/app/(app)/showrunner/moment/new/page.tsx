import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { isRowId } from "@/lib/showrunner/editorial";
import { CaptureForm } from "../CaptureForm";

export const dynamic = "force-dynamic";

/**
 * What just happened? (Tom, 2026-12-06): the start of every video now. Tom talks or types what happened; Johnny
 * decides if it is a story, which thread it serves, and how to tell it. No categories to pick, no calendar.
 */
export default async function NewMomentPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  await requireAppBrand();
  // From Spark inside a video (Tom, 2026-12-06): Make it fills that video instead of starting another.
  const { plan } = await searchParams;
  const forPlan = typeof plan === "string" && isRowId(plan) ? plan : null;
  return (
    <div className="px-4 py-5 sm:p-8">
      <Link href={forPlan ? `/showrunner/video/${encodeURIComponent(forPlan)}` : "/showrunner/editor"} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> {forPlan ? "Back to the video" : "Videos"}
      </Link>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">What just happened?</h1>
      <p className="mt-1 text-sm text-slate-600">Say it the way you’d tell a friend. Tap the mic on your keyboard to talk. It stays private.</p>
      <CaptureForm forPlan={forPlan} />
    </div>
  );
}
