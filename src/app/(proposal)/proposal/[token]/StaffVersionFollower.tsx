"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { hasInternalViewerCookie } from "@/lib/quotes/internalViewer";

const POLL_MS = 5000;

/**
 * Mount gate (also unit-tested): the staff follower only ever mounts when
 * the internal marker is present (query `?internal=1` once, then the cookie).
 * Client (non-internal) pages never render this component, so they never
 * poll the version endpoint.
 */
export function shouldMountStaffVersionFollower(input: {
  internalParam: string | null | undefined;
  cookieHeader: string | null | undefined;
}): boolean {
  if (input.internalParam === "1") return true;
  return hasInternalViewerCookie(input.cookieHeader);
}

/**
 * Staff-only tab follower for `/proposal/[token]`. Polls the version
 * endpoint every 5 s while the tab is visible and refreshes the server
 * component when a builder save moved `publishedAt`/revision. Fetches the
 * public token's `{ publishedAt, version }` only — never tracking, never a
 * write. Returns null: it renders nothing.
 */
export default function StaffVersionFollower({
  token,
  initialPublishedAt,
  initialVersion,
}: {
  token: string;
  initialPublishedAt: string;
  initialVersion: number;
}) {
  const router = useRouter();
  const seen = useRef({ publishedAt: initialPublishedAt, version: initialVersion });
  const endpoint = `/api/proposal/${encodeURIComponent(token)}/version`;

  useEffect(() => {
    let cancelled = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const data: unknown = await response.json();
        if (
          !data ||
          typeof data !== "object" ||
          typeof (data as Record<string, unknown>).publishedAt !== "string" ||
          typeof (data as Record<string, unknown>).version !== "number"
        ) {
          return;
        }
        const next = {
          publishedAt: (data as { publishedAt: string }).publishedAt,
          version: (data as { version: number }).version,
        };
        const prev = seen.current;
        if (next.publishedAt !== prev.publishedAt || next.version !== prev.version) {
          seen.current = next;
          router.refresh();
        }
      } catch {
        // Version polling must never break the proposal page.
      }
    }
    const timer = window.setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [endpoint, router]);

  return null;
}
