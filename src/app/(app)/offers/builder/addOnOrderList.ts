// Moves one optional add-on next to its neighbour in the proposal's add-on
// order. `ids` is the order the proposal shows now (monthly and one-time
// together); ids kept in `saved` that are not shown stay after them.
export function swapAddOnOrder(
  ids: string[],
  id: string,
  neighborId: string,
  saved: string[] | undefined,
): string[] | null {
  const order = [...ids];
  const from = order.indexOf(id);
  const to = order.indexOf(neighborId);
  if (from < 0 || to < 0) return null;
  [order[from], order[to]] = [order[to], order[from]];
  const rest = (saved ?? []).filter((key) => !order.includes(key));
  return [...order, ...rest];
}
