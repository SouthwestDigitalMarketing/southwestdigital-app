/**
 * Server-side backstop against a builder save that would blank out a saved offer.
 *
 * INCIDENT 2026-12-05 15:56 UTC: an existing offer was opened in the proposal
 * builder from a browser with no local draft for it. The builder rendered
 * empty defaults (no company, no owners, no accounts) and Spec 11 autosave
 * saved those defaults over quote.snapshotJson and republished them
 * (publishedSnapshotJson + the latest quote_revisions row). The client now
 * loads the saved snapshot before it renders or saves (offerBuilderHydration),
 * and this guard makes the server refuse the same shape of write if any client
 * path ever regresses.
 *
 * Deliberately narrow: it only refuses when the STORED snapshot has real
 * content (accounts, a company name, or a named owner) and the snapshot that
 * would be written has none of the three. Normal edits — removing an account,
 * renaming the company, changing an owner — always keep at least one signal
 * and still save. A brand-new offer has nothing stored, so it always saves.
 */

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : null;
}

function nonEmptyString(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function nonEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

/** True when the assessment lists any account, on the flat list or any bundled company. */
function hasAccounts(assessment: JsonRecord | null): boolean {
  if (!assessment) return false;
  if (nonEmptyArray(assessment.accounts)) return true;
  if (Array.isArray(assessment.companies)) {
    return assessment.companies.some((company) => nonEmptyArray(asRecord(company)?.accounts));
  }
  return false;
}

function hasCompanyName(contactInfo: JsonRecord | null, assessment: JsonRecord | null): boolean {
  if (nonEmptyString(contactInfo?.companyName)) return true;
  if (nonEmptyString(assessment?.companyName)) return true;
  if (Array.isArray(assessment?.companies)) {
    return assessment.companies.some((company) => nonEmptyString(asRecord(company)?.name));
  }
  return false;
}

function hasNamedOwner(contactInfo: JsonRecord | null, assessment: JsonRecord | null): boolean {
  if (Array.isArray(contactInfo?.owners)) {
    const named = contactInfo.owners.some((owner) => {
      const record = asRecord(owner);
      return (
        nonEmptyString(record?.firstName) ||
        nonEmptyString(record?.lastName) ||
        nonEmptyString(record?.email)
      );
    });
    if (named) return true;
  }
  return nonEmptyString(assessment?.clientName);
}

/** Does this builder snapshot carry any of the content the guard protects? */
export function builderSnapshotHasContent(snapshot: {
  contactInfo?: unknown;
  assessment?: unknown;
}): boolean {
  const contactInfo = asRecord(snapshot.contactInfo);
  const assessment = asRecord(snapshot.assessment);
  return (
    hasAccounts(assessment) ||
    hasCompanyName(contactInfo, assessment) ||
    hasNamedOwner(contactInfo, assessment)
  );
}

export const BUILDER_ERASE_REFUSED_MESSAGE =
  "Not saved: this would erase the saved offer (no company, owners or accounts). Reload the page to load the saved offer.";

/**
 * True when writing `incoming` over `stored` would erase a populated offer.
 *
 * `incoming` follows the save actions' merge rule: a missing contactInfo or
 * assessment keeps the stored one, so only fields the client actually sent
 * can erase anything.
 */
export function builderSaveWouldEraseOffer(
  stored: unknown,
  incoming: { contactInfo?: unknown; assessment?: unknown },
): boolean {
  const previous = asRecord(stored) ?? {};
  if (!builderSnapshotHasContent(previous)) return false;
  const next = {
    contactInfo: incoming.contactInfo ?? previous.contactInfo,
    assessment: incoming.assessment ?? previous.assessment,
  };
  return !builderSnapshotHasContent(next);
}

/** Throws the refusal the builder header shows as a failed save. */
export function assertBuilderSaveKeepsOffer(
  stored: unknown,
  incoming: { contactInfo?: unknown; assessment?: unknown },
): void {
  if (builderSaveWouldEraseOffer(stored, incoming)) {
    throw new Error(BUILDER_ERASE_REFUSED_MESSAGE);
  }
}
