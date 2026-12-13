import { ItemDetail } from "../../shared";

export const dynamic = "force-dynamic";

export default async function IsuzuUpgradePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ItemDetail kind="upgrade" slug={slug} />;
}
