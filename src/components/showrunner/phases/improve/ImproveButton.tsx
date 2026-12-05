"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";

/**
 * The red "Improve …" button on the Idea, Hook and Script screens (Tom, 2026-12-05). Opens its sheet on a tap, or at
 * once when the page was opened with ?improve=1 (the score bar's numbers link there; the Score page's analyze=1 too). Closing drops improve=1 from
 * the address so a reload does not open it again.
 */
export function useImproveOpen(): [boolean, (open: boolean) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const asked = search.get("improve") === "1" || search.get("analyze") === "1";
  const [open, setOpenState] = useState(asked);
  // A tap on the score bar while already on this screen changes only the address: open then too.
  const [wasAsked, setWasAsked] = useState(asked);
  if (asked !== wasAsked) {
    setWasAsked(asked);
    if (asked) setOpenState(true);
  }
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next && (search.get("improve") || search.get("analyze"))) {
      const params = new URLSearchParams(search.toString());
      params.delete("improve");
      params.delete("analyze");
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }
  };
  return [open, setOpen];
}

export function ImproveButton({
  label,
  disabled = false,
  primary = false,
  sheet,
}: {
  label: string;
  disabled?: boolean;
  /** Red and tall when it is the screen's main step (Script); else a white button under the main one. */
  primary?: boolean;
  /** The sheet to show while open; gets its close function. */
  sheet: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useImproveOpen();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={
          primary
            ? "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white disabled:opacity-50"
            : "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 disabled:opacity-50"
        }
      >
        <Sparkles size={primary ? 18 : 16} aria-hidden="true" className={primary ? undefined : "text-[#ff0000]"} /> {label}
      </button>
      {open && !disabled ? sheet(() => setOpen(false)) : null}
    </>
  );
}
