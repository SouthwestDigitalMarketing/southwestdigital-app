import { PlanOverview } from "../../plan";
import { ItemDetail } from "../../shared";

export const dynamic = "force-dynamic";

export default async function IsuzuRepairPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <ItemDetail kind="repair" slug={slug}>
      <PlanOverview slug={slug} />
    </ItemDetail>
  );
}
