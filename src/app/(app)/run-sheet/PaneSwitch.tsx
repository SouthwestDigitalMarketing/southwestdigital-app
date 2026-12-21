"use client";

import { useState, useTransition } from "react";
import { PANE_LABEL, type Pane } from "@/lib/run-sheet/panes";
import { setTaskPane } from "./actions";

/** Moves a task to the other pane when the guess from its title is wrong. */
export function PaneSwitch({ itemId, pane }: { itemId: string; pane: Pane }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const other: Pane = pane === "clients" ? "other" : "clients";
  return (
    <span>
      {PANE_LABEL[pane]}{" "}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            try {
              await setTaskPane(itemId, other);
            } catch {
              setFailed(true);
            }
          })
        }
        className="ml-2 text-sky-700 underline disabled:opacity-50"
      >
        Move to {PANE_LABEL[other]}
      </button>
      {failed ? <span className="ml-2 text-red-700">That did not save. Try again.</span> : null}
    </span>
  );
}
