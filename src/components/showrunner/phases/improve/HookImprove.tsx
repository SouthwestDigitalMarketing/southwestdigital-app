"use client";

import { buildHookOption, type HookOption } from "@/lib/showrunner/improve";
import { applyHookImprove } from "./actions";
import { ImproveButton } from "./ImproveButton";
import { ImproveSheet, type ImproveApply } from "./ImproveSheet";

/**
 * Improve hook on the Hook screen (Tom, 2026-12-05). Apply saves the taken words as an edit of the picked option
 * (a new plan version, through editOption) and the live score as the hook estimate.
 */
export function HookImprove({
  planId,
  title,
  index,
  option,
  filmed,
  uploaded,
}: {
  planId: string;
  title: string;
  /** The picked option's index. */
  index: number;
  option: HookOption;
  /** ripley has the footage: the first line can no longer change. */
  filmed: boolean;
  /** The video is on YouTube already. */
  uploaded: boolean;
}) {
  const notes = [
    ...(uploaded ? ["This changes the plan. To change the title on YouTube, tell Johnny."] : []),
    ...(filmed ? ["The first line is in the footage now, so only the title and thumbnail words can change."] : []),
  ];
  const apply: ImproveApply = async (result, taken, live) => {
    const built = buildHookOption(option, result.cards, taken);
    const changed = built.title !== option.title || built.thumbnail !== option.thumbnail || built.firstLine !== option.firstLine;
    // A note for the Score page: what still holds the hook back when nothing was taken.
    const note = taken.size === 0 ? (result.reasons[0]?.text ?? "") : "";
    const saved = await applyHookImprove(planId, index, changed ? built : null, live, result.score, note);
    return saved.ok ? null : saved.error;
  };
  return (
    <ImproveButton
      label="Improve hook"
      sheet={(close) => <ImproveSheet planId={planId} phase="hook" title={title} notes={notes} onApply={apply} onClose={close} />}
    />
  );
}
