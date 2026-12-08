// The proposal card lists optional add-ons the way the builder's Services step
// shows them: monthly add-ons first, then one-time ones, each kept in the
// staff-set order (the step's up/down arrows), so every proposal can be ordered
// on its own.
export function orderOptionalAddOns<T extends { billEvery?: string }>(rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => Number(!a.row.billEvery) - Number(!b.row.billEvery) || a.index - b.index)
    .map(({ row }) => row);
}
