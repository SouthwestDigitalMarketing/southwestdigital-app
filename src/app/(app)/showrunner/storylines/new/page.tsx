import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { isRowId, safeBack } from "@/lib/showrunner/editorial";
import { StoryForm } from "../StoryForm";

export const dynamic = "force-dynamic";

/**
 * New storyline (Tom, 2026-12-06), from "+ New storyline…" in a draft's Storyline list or from the storylines list.
 * ?moment= is the draft it came from (Johnny drafts from it, and the new storyline is put on it); ?back= is where the
 * Back button goes (a Showrunner page only).
 */
export default async function NewStoryPage({ searchParams }: { searchParams: Promise<{ moment?: string | string[]; back?: string | string[] }> }) {
  await requireAppBrand();
  const { moment, back } = await searchParams;
  const momentId = typeof moment === "string" && isRowId(moment) ? moment : null;
  const backTo = safeBack(back) ?? "/showrunner/storylines";
  return (
    <div className="px-4 py-5 sm:p-8">
      <Link href={backTo} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> Back
      </Link>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">New storyline</h1>
      <p className="mt-1 text-sm text-slate-600">A question that runs across several videos, moved forward by real events.</p>
      <div className="max-w-2xl">
        <StoryForm momentId={momentId} back={backTo} />
      </div>
    </div>
  );
}
