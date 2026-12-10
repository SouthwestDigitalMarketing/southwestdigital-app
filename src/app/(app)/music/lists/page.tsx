import Link from "next/link";
import { requireStaffBrand } from "@/lib/brands/staff";
import { parseLists } from "@/lib/music/occasionLists";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { NewListForm } from "./ListsClient";

export const dynamic = "force-dynamic";

/** Set lists (Tom, 2026-12-10): named lists for occasions, e.g. blues night, Christmas, open mic jam, top 40. */
export default async function MusicListsPage() {
  const { dataContext } = await requireStaffBrand();
  const row = await withBrandDataTransaction(dataContext, (tx) =>
    tx.musicSetList.findUnique({ where: { brandId: dataContext.brandId }, select: { lists: true } }),
  );
  const lists = row ? parseLists(row.lists) : [];

  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Set lists</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">A list of songs for each kind of night. The wedding songs stay on the Wedding tab.</p>
      {lists.length ? (
        <ul className="mt-5 grid max-w-4xl gap-3 sm:grid-cols-2">
          {lists.map((list) => (
            <li key={list.id}>
              <Link href={`/music/lists/${list.id}`} className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400">
                <span className="block font-semibold text-slate-900">{list.name}</span>
                <span className="block text-sm text-slate-600">
                  {list.songs.length === 1 ? "1 song" : `${list.songs.length} songs`}
                  {list.songs.length ? ` · ${list.songs.slice(0, 3).map((s) => s.title).join(", ")}${list.songs.length > 3 ? "…" : ""}` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <NewListForm taken={lists.map((list) => list.name)} />
    </div>
  );
}
