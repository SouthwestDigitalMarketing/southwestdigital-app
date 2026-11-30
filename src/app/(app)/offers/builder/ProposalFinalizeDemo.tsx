"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Send, Upload } from "lucide-react";
import ProposalAppDemoHeader from "./ProposalAppDemoHeader";
import CompanyMismatchWarningForOffer from "./CompanyMismatchWarning";
import PricingSnapshotSidebar from "./PricingSnapshotSidebar";
import { useOfferAutosave } from "./useOfferAutosave";
import { readOfferBuilderSaveInput } from "./offerBuilderSave";
import {
  clientUrlFromStatus,
  finalizeStatusLine,
  shouldShowUpdateButton,
} from "./offerLiveView";
import {
  publishOfferChangesAction,
  syncOfferContactsAction,
} from "../who/actions";
import {
  getProposalPricingSnapshotCleanupCard,
  getProposalPricingSnapshotItems,
  useProposalAssessmentDemoState,
} from "./ProposalCreationWorkspaceDemo";

function withQuery(href: string, query: string) {
  if (!query) return href;
  return `${href}${href.includes("?") ? "&" : "?"}${query}`;
}

export default function ProposalFinalizeDemo() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const offerId = searchParams.get("offer");
  const { assessment } = useProposalAssessmentDemoState();
  const autosave = useOfferAutosave(offerId);
  const [updateState, setUpdateState] = useState<"idle" | "updating" | "error">("idle");
  const [updateError, setUpdateError] = useState<string | null>(null);

  const showUpdateButton = shouldShowUpdateButton(autosave.live);
  const clientUrl = clientUrlFromStatus(autosave.live);
  // Never publish stale edits over a newer draft: wait out an in-flight save.
  const updateDisabled = updateState === "updating" || autosave.phase === "saving";

  async function updateClientProposal() {
    if (!offerId) return;
    setUpdateState("updating");
    setUpdateError(null);
    try {
      const input = readOfferBuilderSaveInput();
      if (input.people.length > 0) {
        await syncOfferContactsAction({
          companyName: input.companyName,
          people: input.people,
        });
      }
      await publishOfferChangesAction(offerId, {
        contactInfo: input.contactInfo,
        assessment: input.assessment,
        isTestProposal: input.isTestProposal,
        pricing: input.pricing,
      });
      autosave.refresh();
      setUpdateState("idle");
    } catch (error) {
      setUpdateState("error");
      setUpdateError(error instanceof Error ? error.message : "Update failed");
    }
  }

  return (
    <main className="min-h-screen">
      <section className="w-full px-5 py-6 lg:px-8">
        <ProposalAppDemoHeader
          currentStep="finalize"
        />
        <CompanyMismatchWarningForOffer offerId={offerId} />

        <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            <section className="proposal-builder-card overflow-hidden rounded-[1.5rem] border border-slate-300 shadow-sm">
              <div className="bg-white px-5 py-6">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">Proposal status</h2>
                <p role="status" className="mt-4 text-sm text-slate-700">
                  {finalizeStatusLine(autosave.live)}
                </p>
                {clientUrl ? (
                  <p className="mt-2 text-sm text-slate-500">
                    Client link:{" "}
                    <a href={clientUrl} target="_blank" rel="noreferrer" className="break-all underline">
                      {clientUrl}
                    </a>
                  </p>
                ) : null}
                {showUpdateButton ? (
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => void updateClientProposal()}
                      disabled={updateDisabled}
                      title={autosave.phase === "saving" ? "Wait for the autosave to finish first." : undefined}
                      className="ui-action-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Upload className="h-4 w-4" />
                      {updateState === "updating" ? "Updating…" : "Update client's proposal"}
                    </button>
                  </div>
                ) : null}
                {updateState === "error" && updateError ? (
                  <p className="mt-3 text-sm text-rose-700">{updateError}</p>
                ) : null}
                <div className="mt-6 border-t border-slate-100 pt-6">
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900">Send</h2>
                  <p className="mt-4 text-sm text-slate-500">
                    Continue to the email step to send the proposal from your connected
                    mailbox, or mark it as sent if you shared the link another way.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Link
                      href={withQuery("/offers/cover", query)}
                      className="ui-action-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
                    >
                      <Send className="h-4 w-4" />
                      Continue to email
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          </div>
          <PricingSnapshotSidebar
            items={getProposalPricingSnapshotItems(assessment)}
            cleanupCard={getProposalPricingSnapshotCleanupCard(assessment)}
            hideLabel
          />
        </div>
      </section>
    </main>
  );
}
