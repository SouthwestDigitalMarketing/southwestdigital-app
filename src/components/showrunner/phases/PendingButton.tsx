"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * A form's submit button that disables itself while the server action runs, so a double tap on the phone does not
 * submit twice (two empty videos from New video, two Start filming calls).
 */
export function PendingButton({ className, children, pendingText }: { className: string; children: ReactNode; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`${className} disabled:cursor-wait disabled:opacity-60`}>
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
