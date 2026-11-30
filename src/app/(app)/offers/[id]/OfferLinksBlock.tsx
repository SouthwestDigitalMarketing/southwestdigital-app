"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";

/**
 * Spec 11 offer links (Builder B).
 *
 * Self-contained block: a later "Mark credit applied" control gets its own
 * section and does not touch this one.
 */
export default function OfferLinksBlock({
  clientUrl,
  staffUrl,
}: {
  clientUrl: string;
  staffUrl: string;
}) {
  const [copied, setCopied] = useState<"client" | "staff" | null>(null);

  async function copy(which: "client" | "staff", url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(which);
      window.setTimeout(() => {
        setCopied((current) => (current === which ? null : current));
      }, 2000);
    } catch {
      // Clipboard access can fail in an insecure browser context.
    }
  }

  const rows = [
    { which: "client" as const, label: "Client link (send this)", url: clientUrl },
    { which: "staff" as const, label: "Staff link (does not count as a view)", url: staffUrl },
  ];

  return (
    <section aria-label="Proposal links" className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-base font-semibold text-slate-800">Proposal links</h2>
      <div className="mt-3 space-y-3">
        {rows.map((row) => (
          <div key={row.which}>
            <div className="text-sm font-medium text-slate-700">{row.label}</div>
            <div className="mt-1 flex items-center gap-2">
              <input
                readOnly
                value={row.url}
                aria-label={row.label}
                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copy(row.which, row.url)}
                aria-label={copied === row.which ? `Copied ${row.label}` : `Copy ${row.label}`}
                title={`Copy ${row.label}`}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50"
              >
                {copied === row.which ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
              <a
                href={row.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${row.label}`}
                title={`Open ${row.label}`}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
