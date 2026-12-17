import { PlanStage } from "../../../plan";

export const dynamic = "force-dynamic";

export default async function IsuzuRepairStagePage({ params }: { params: Promise<{ slug: string; stage: string }> }) {
  const { slug, stage } = await params;
  return <PlanStage slug={slug} stage={stage} />;
}
