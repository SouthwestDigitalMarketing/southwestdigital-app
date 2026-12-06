import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { isRowId, safeBack, THREADS, type Thread } from "@/lib/showrunner/editorial";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { StoryForm } from "../StoryForm";

export const dynamic = "force-dynamic";

/** Edit a storyline (Tom, 2026-12-06): title, question, where it's going, threads, state. ?back= returns to the take. */
export default async function EditStoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string | string[] }> }) {
  const { id } = await params;
  if (!isRowId(id)) notFound();
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const story = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStory.findFirst({ where: { id, brandId: context.brandId }, select: { title: true, question: true, destination: true, threads: true, state: true } }),
  );
  if (!story) notFound();
  const backTo = safeBack((await searchParams).back) ?? "/showrunner/storylines";
  return (
    <div className="px-4 py-5 sm:p-8">
      <Link href={backTo} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> Back
      </Link>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">Edit storyline</h1>
      <p className="mt-1 text-sm text-slate-600">The storyline guides Johnny: every episode on it is framed to move its question toward where it’s going.</p>
      <StoryForm
        momentId={null}
        back={backTo}
        storyId={id}
        initial={{
          title: story.title,
          question: story.question ?? "",
          destination: story.destination ?? "",
          threads: story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread)),
          state: story.state,
        }}
      />
    </div>
  );
}
