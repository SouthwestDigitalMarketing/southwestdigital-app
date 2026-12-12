import { ItemsTable } from "../shared";

export const dynamic = "force-dynamic";

/** Repairs (Tom, 2026-12-12): trans, brakes, tires, lights, seatbelt. */
export default function IsuzuRepairsPage() {
  return <ItemsTable kind="repair" title="Repairs" intro="What is broken and where each fix stands. Tap a row for its details and notes." />;
}
