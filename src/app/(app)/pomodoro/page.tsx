import type { Viewport } from "next";
import { requireStaffBrand } from "@/lib/brands/staff";
import { PomodoroTimer } from "./PomodoroTimer";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default async function PomodoroPage() {
  await requireStaffBrand();
  return <PomodoroTimer />;
}
