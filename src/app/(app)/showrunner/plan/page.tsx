import { redirect } from "next/navigation";

/** Planning is step 1 of New video now (Tom, 2026-12-03); old links land there. */
export default async function PlanAVideoPage({ searchParams }: { searchParams: Promise<{ idea?: string | string[] }> }) {
  const { idea } = await searchParams;
  redirect(typeof idea === "string" ? `/showrunner/new?idea=${encodeURIComponent(idea)}` : "/showrunner/new");
}
