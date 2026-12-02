import { fixPhoneAppHref } from "@/lib/showrunner/production";

/**
 * The phone holds the SWapp app back in the background, so the send stalls (Tom, 2026-12-02: a send sat at 65%).
 * Tap: the app opens its own Android settings page, where App battery usage → Unrestricted fixes it.
 */
export function PhoneBlockedLink() {
  return (
    <a href={fixPhoneAppHref()} className="mt-3 block rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
      Phone is blocking background uploads — tap to fix
    </a>
  );
}
