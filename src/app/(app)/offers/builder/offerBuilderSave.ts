"use client";

import { readProposalBuilderLocalState } from "./ProposalBuilderStorage";
import { ensureOfferBuilderHydrated } from "./offerBuilderHydration";
import {
  getProposalPricingSnapshotPricing,
  type AssessmentState,
} from "./ProposalCreationWorkspaceDemo";
import type { ContactInfoState } from "./ProposalContactInfoState";
import {
  saveOfferBuilderStateAction,
  syncOfferContactsAction,
} from "../who/actions";
import type { OfferBuilderState as SaveOfferBuilderStateInput } from "@/lib/quotes/offerLiveStatus";

/**
 * Spec 11 shared builder-save input (Builder B).
 *
 * The same payload the header's manual Save always sent; now also used by the
 * autosave hook and the finalize Update button, so every save path writes the
 * same state through `saveOfferBuilderStateAction`.
 */
export function readOfferBuilderSaveInput(): SaveOfferBuilderStateInput & {
  companyName: string;
  people: Array<{
    contactId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    roleTitle: string;
  }>;
} {
  const localState = readProposalBuilderLocalState();
  const contactInfo = localState.contactInfo as ContactInfoState | undefined;
  const people =
    contactInfo?.owners
      .map((owner) => ({
        contactId: owner.crmContactId ?? "",
        firstName: owner.firstName,
        lastName: owner.lastName,
        email: owner.email,
        phone: owner.phone,
        roleTitle:
          contactInfo.primaryContact.ownerId === owner.id
            ? contactInfo.primaryContact.role
            : "",
      }))
      .filter((person) => person.contactId) ?? [];
  return {
    companyName: contactInfo?.companyName ?? "",
    people,
    contactInfo,
    assessment: localState.assessment,
    isTestProposal: localState.assessment?.isTestProposal === true,
    pricing: getProposalPricingSnapshotPricing(localState.assessment as AssessmentState),
  };
}

/** One builder save: sync contacts, then save builder state. Returns live status. */
export async function saveOfferBuilderNow(offerId: string) {
  // INCIDENT 2026-12-05: every save path (autosave, Save, Save & exit) waits
  // until the saved offer is in this browser, and refuses if it could not be
  // loaded, so local defaults are never sent in place of the real offer.
  const hydration = await ensureOfferBuilderHydrated(offerId);
  if (hydration !== "ready") {
    throw new Error("Not saved: the saved offer could not be loaded. Reload the page.");
  }
  const input = readOfferBuilderSaveInput();
  if (input.people.length > 0) {
    await syncOfferContactsAction({
      companyName: input.companyName,
      people: input.people,
    });
  }
  return saveOfferBuilderStateAction(offerId, {
    contactInfo: input.contactInfo,
    assessment: input.assessment,
    isTestProposal: input.isTestProposal,
    pricing: input.pricing,
  });
}
