/**
 * Plain-English line under the step 4 header (Tom, 2026-12-08): what they chose, built from
 * the proposal's data. "Improve plan, plus your 2026 catch-up and 1099 Preparation & Filing."
 * Names up to two add-ons and counts the rest; with nothing extra, just "Improve plan."
 */
export function planSummaryLine(planName: string, catchUpYears: number[], addOnNames: string[]) {
  const years = [...new Set(catchUpYears)].sort();
  const parts: string[] = [];
  if (years.length) parts.push(`your ${years.join(" and ")} catch-up`);
  const shown = addOnNames.slice(0, 2);
  parts.push(...shown);
  const more = addOnNames.length - shown.length;
  if (more > 0) parts.push(`${more} more add-on${more === 1 ? "" : "s"}`);
  if (!parts.length) return `${planName} plan.`;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${planName} plan, plus ${list}.`;
}
