"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, LogOut, Save } from "lucide-react";

import { Modal } from "@/components/Modal";
import ProposalAppDemoStepper, { type ProposalAppDemoStep } from "./ProposalAppDemoStepper";
import {
  CONTACT_INFO_STORAGE_KEY,
  readProposalBuilderLocalState,
  subscribeToProposalBuilderState,
} from "./ProposalBuilderStorage";
import { getOfferBuilderContextAction } from "../who/actions";
import {
  formatPersonName,
  resolvePrimaryContact,
  type ContactInfoState,
} from "./ProposalContactInfoState";
import { useOfferAutosave } from "./useOfferAutosave";
import { saveOfferBuilderNow } from "./offerBuilderSave";
import {
  autosaveIndicatorText,
  hasLiveUrls,
  staffUrlFromStatus,
  unlinkedButtonLabel,
} from "./offerLiveView";

/** Named target so repeat "Open proposal" clicks reuse one tab. */
const PROPOSAL_WINDOW_NAME = "proposal-live-preview";

export default function ProposalAppDemoHeader({
  currentStep,
}: {
  currentStep: ProposalAppDemoStep;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const offerId = searchParams.get("offer");
  const autosave = useOfferAutosave(offerId);
  const staffUrl = staffUrlFromStatus(autosave.live);
  const linksReady = hasLiveUrls(autosave.live);
  // A frozen quote with no published link never gets one: label the
  // disabled buttons as locked instead of "Saving…".
  const pendingLabel = unlinkedButtonLabel(autosave.live, autosave.frozen);
  const [isExitDialogOpen, setIsExitDialogOpen] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);
  const [staffLinkCopied, setStaffLinkCopied] = useState(false);
  const proposalWindowRef = useRef<Window | null>(null);
  const [builderContext, setBuilderContext] = useState({
    offerCode: offerId ?? "",
    contactName: "",
  });
  useEffect(() => {
    let disposed = false;

    function localPrimaryContactName() {
      const contactInfo = readProposalBuilderLocalState().contactInfo as ContactInfoState | undefined;
      if (!contactInfo?.primaryContact || !Array.isArray(contactInfo.owners)) return "";
      const primary = resolvePrimaryContact(contactInfo);
      return formatPersonName(primary.firstName, primary.lastName);
    }

    function syncLocalContactName() {
      const contactName = localPrimaryContactName();
      // Assessment edits announce on every keystroke, so bail out when the
      // label is unchanged rather than re-rendering the header each time.
      setBuilderContext((current) =>
        current.contactName === contactName ? current : { ...current, contactName },
      );
    }

    // Hydrate the label from the builder's external localStorage state, then
    // keep it current through the subscription below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBuilderContext({
      offerCode: offerId ?? "",
      contactName: localPrimaryContactName(),
    });
    // Only contact-info writes can change this label. Filtering here keeps the
    // header from re-parsing both stored blobs on every assessment keystroke.
    const unsubscribe = subscribeToProposalBuilderState((changedKey) => {
      if (changedKey !== undefined && !changedKey.startsWith(CONTACT_INFO_STORAGE_KEY)) return;
      syncLocalContactName();
    });

    if (offerId) {
      void getOfferBuilderContextAction(offerId).then((context) => {
        if (disposed || !context) return;
        setBuilderContext((current) => ({
          offerCode: context.offerCode,
          contactName: localPrimaryContactName() || current.contactName || context.contactName,
        }));
      }).catch(() => {});
    }

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [offerId]);

  useEffect(() => {
    if (!staffLinkCopied) return;

    const timeoutId = window.setTimeout(() => setStaffLinkCopied(false), 2000);
    return () => window.clearTimeout(timeoutId);
  }, [staffLinkCopied]);

  function openStaffProposal() {
    if (!staffUrl) return;
    // Already open: just focus it instead of navigating away from the reader.
    const openProposal = proposalWindowRef.current;
    if (openProposal && !openProposal.closed) {
      openProposal.focus();
      return;
    }
    // A named target means repeat clicks reuse the same tab, and opening from
    // the click handler keeps it working under popup blockers.
    const proposalWindow = window.open(staffUrl, PROPOSAL_WINDOW_NAME);
    if (!proposalWindow) return;
    proposalWindowRef.current = proposalWindow;
    proposalWindow.focus();
  }

  async function copyStaffLink() {
    if (!staffUrl) return;
    try {
      await navigator.clipboard.writeText(staffUrl);
      setStaffLinkCopied(true);
    } catch {
      // Clipboard access can fail in an insecure browser context.
    }
  }

  function exitToOffers() {
    router.push("/offers?bucket=draft");
  }

  function requestExit() {
    setExitError(null);
    setIsExitDialogOpen(true);
  }

  async function saveAndExit() {
    if (!offerId) {
      setIsExitDialogOpen(false);
      exitToOffers();
      return;
    }
    // Nothing changed since the last successful save: skip the server call.
    // A never-saved offer still saves so the staff link exists. (This only
    // tracks in-session edits — localStorage content older than the session
    // is not compared.)
    const needsSave = autosave.dirty || !autosave.live || autosave.live.state === "new";
    if (!needsSave) {
      setIsExitDialogOpen(false);
      exitToOffers();
      return;
    }
    setIsExiting(true);
    setExitError(null);
    try {
      await saveOfferBuilderNow(offerId);
      setIsExitDialogOpen(false);
      exitToOffers();
    } catch (error) {
      setExitError(error instanceof Error ? error.message : "Save failed");
    } finally {
      setIsExiting(false);
    }
  }

  // INCIDENT 2026-12-05: while the saved offer loads into this browser (or
  // if it could not be loaded) nothing saves; say so instead of "Saved".
  const hydration = autosave.hydration ?? "ready";
  const saveIndicator = autosave.frozen
    ? "Locked"
    : hydration === "loading"
      ? "Loading saved offer…"
      : hydration === "failed"
        ? "Could not load saved offer — reload the page"
        : autosaveIndicatorText(autosave.phase, autosave.dirty) || (autosave.live ? "Saved" : "");
  const saving = autosave.phase === "saving";
  const saveBlocked = hydration !== "ready";

  return (
    <header className="proposal-builder-header pb-4 [&_a]:cursor-pointer [&_button:not(:disabled)]:cursor-pointer [&_button:disabled]:cursor-not-allowed">
      <div>
        <p
          className="mb-1 text-center text-sm font-semibold text-slate-600"
          title={builderContext.offerCode || undefined}
        >
          <span className="font-mono text-slate-800">
            {builderContext.offerCode ? `*${builderContext.offerCode.slice(-4)}` : "New offer"}
          </span>{" "}
          for {builderContext.contactName || "Primary contact not set"}
        </p>
        <div className="flex items-center justify-center gap-2">
        <div className="flex h-11 items-center gap-2">
          <button
            type="button"
            onClick={openStaffProposal}
            disabled={!linksReady}
            aria-label={linksReady ? "Open proposal" : pendingLabel}
            title={linksReady ? "Open the staff proposal link (does not count as a view)" : pendingLabel}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-slate-500 transition hover:text-slate-900 disabled:opacity-40"
          >
            <ExternalLink className="h-4 w-4" />
            {linksReady ? "Open proposal" : pendingLabel}
          </button>
          <button
            type="button"
            onClick={() => void copyStaffLink()}
            disabled={!linksReady}
            aria-label={linksReady ? (staffLinkCopied ? "Copied!" : "Copy staff link") : pendingLabel}
            title={linksReady ? "Copy the staff proposal link (does not count as a view)" : pendingLabel}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-slate-500 transition hover:text-slate-900 disabled:opacity-40"
          >
            {staffLinkCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {staffLinkCopied ? "Copied!" : linksReady ? "Copy staff link" : pendingLabel}
          </button>
          <button
            type="button"
            onClick={() => autosave.saveNow()}
            disabled={saving || autosave.frozen || saveBlocked}
            aria-label={saving ? "Saving" : autosave.frozen ? "Locked" : "Save"}
            title={saving ? "Saving" : autosave.frozen ? "Locked" : "Save"}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-[0px] font-semibold transition hover:opacity-75 disabled:opacity-40 ${
              autosave.phase === "retrying"
                ? "text-rose-700"
                : "text-slate-500 hover:text-slate-900"
            }`}
            aria-live="polite"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : autosave.frozen ? "Locked" : "Save"}
          </button>
          {saveIndicator ? (
            <span
              aria-live="polite"
              className={`text-xs font-medium ${hydration === "failed" ? "text-rose-700" : "text-slate-500"}`}
            >
              {saveIndicator}
            </span>
          ) : null}
          <button
            type="button"
            onClick={requestExit}
            disabled={saving}
            aria-label="Exit"
            title="Exit"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:text-slate-900 hover:opacity-75 disabled:opacity-40"
          >
            <LogOut className="h-4 w-4 scale-x-[-1]" />
          </button>
        </div>
        </div>
        <div className="mx-auto w-full max-w-[1220px]">
          <div className="min-w-0">
            <ProposalAppDemoStepper currentStep={currentStep} />
          </div>
        </div>
      </div>
      {isExitDialogOpen ? (
        <Modal onClose={() => setIsExitDialogOpen(false)} labelledBy="exit-dialog-title" className="!w-fit max-w-[calc(100vw-2rem)]" busy={isExiting || saving}>
          <div className="p-5 sm:p-6">
            <h2 id="exit-dialog-title" className="text-xl font-semibold text-slate-950">Save before exiting?</h2>
            {exitError ? (
              <p className="mt-3 text-sm text-rose-700">{exitError}</p>
            ) : null}
            <div className="mt-6 flex flex-nowrap items-stretch justify-end gap-2">
              <button type="button" onClick={() => setIsExitDialogOpen(false)} className="whitespace-nowrap rounded-lg px-3 py-2 text-base font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">Continue editing</button>
              <button type="button" onClick={() => { setIsExitDialogOpen(false); exitToOffers(); }} className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold text-slate-700 transition hover:bg-slate-50">Exit without saving</button>
              <button type="button" onClick={() => void saveAndExit()} disabled={isExiting || saving} className="ui-action-primary whitespace-nowrap rounded-lg px-3 py-2 text-base font-semibold transition disabled:opacity-50">{isExiting ? "Saving…" : "Save & exit"}</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </header>
  );
}
