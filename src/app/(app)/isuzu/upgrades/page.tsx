import { ItemsTable } from "../shared";

export const dynamic = "force-dynamic";

/** Upgrades (Tom, 2026-12-12): wrap, aircon, privacy, storage. */
export default function IsuzuUpgradesPage() {
  return <ItemsTable kind="upgrade" title="Upgrades" intro="Things to add once the repairs are done. Tap a row for its details and notes." />;
}
