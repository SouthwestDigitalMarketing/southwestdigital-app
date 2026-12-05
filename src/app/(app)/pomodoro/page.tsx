import { requireStaffBrand } from "@/lib/brands/staff";
import { PomodoroTimer } from "./PomodoroTimer";

export const dynamic = "force-dynamic";

export default async function PomodoroPage() {
  await requireStaffBrand();
  return <PomodoroTimer />;
}
