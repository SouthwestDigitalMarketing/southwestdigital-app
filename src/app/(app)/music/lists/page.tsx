import { requireStaffBrand } from "@/lib/brands/staff";
import { loadLists } from "@/lib/music/data";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { WhatsPlaying } from "../ui";
import { ListsClient } from "./ListsClient";

export const dynamic = "force-dynamic";

/** Set lists (Tom, 2026-12-10): named lists for occasions, in his order, plus "What's playing?". */
export default async function MusicListsPage() {
  const { dataContext } = await requireStaffBrand();
  const lists = await withBrandDataTransaction(dataContext, (tx) => loadLists(tx, dataContext.brandId));
  const rows = lists.map((l) => ({ id: l.id, name: l.name, titles: l.songs.map((s) => s.song.title) }));
  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Set lists</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">A list of songs for each kind of night, in play order. Open one and press Go on stage.</p>
      <WhatsPlaying lists={rows.map(({ id, name }) => ({ id, name }))} />
      <ListsClient lists={rows} />
    </div>
  );
}
