/** "msg 3 min ago" (the last ChatGPT message) for the top-bar bridge button (BridgeToggle). */
export function lastMessageText(iso: string | null, now = Date.now()) {
  if (!iso) return "no msg yet";
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "msg just now";
  if (minutes < 90) return `msg ${minutes} min ago`;
  if (minutes < 36 * 60) return `msg ${Math.round(minutes / 60)} h ago`;
  return `msg ${new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" })}`;
}
