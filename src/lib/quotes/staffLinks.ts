// Staff links to a client proposal. `internal=1` marks this browser as ours
// (cookie), so the visit never counts as the client's view. `staffPreview=1`
// is added only when the client could not open the page themselves
// (archived, rejected or expired), because it needs a signed-in staff session.
export function staffProposalHref(path: string, opts: { staffAccess?: boolean } = {}): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}internal=1${opts.staffAccess ? "&staffPreview=1" : ""}`;
}

/** True when only signed-in staff can open the proposal (not the client). */
export function proposalNeedsStaffAccess(input: { status: string; expiresAt?: Date | null }, now = new Date()): boolean {
  const status = input.status.toLowerCase();
  if (status === "archived" || status === "rejected") return true;
  return Boolean(input.expiresAt && input.expiresAt.getTime() < now.getTime());
}
