import { requireStaffBrand } from "@/lib/brands/staff";
import { firmDateKey } from "@/lib/operations/schedule";
import { getSettings, listDrafts, listOpportunities } from "@/lib/speaking/store";

/** Every Speaking tab reads the same brand-scoped list (a few hundred rows at most). */
export async function loadSpeaking() {
  const { dataContext, brand, session } = await requireStaffBrand();
  const [rows, settings, drafts] = await Promise.all([
    listOpportunities(dataContext),
    getSettings(dataContext),
    listDrafts(dataContext, ["draft", "approved"]),
  ]);
  return { rows, settings, drafts, brand, session, dataContext, today: firmDateKey(new Date()) };
}
