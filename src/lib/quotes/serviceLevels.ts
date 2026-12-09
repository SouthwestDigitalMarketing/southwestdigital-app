// What each support level means, in plain words (response times are ceilings, never ranges: Tom, 2026-12-08). Keyed by the catalog's support service name;
// a name not listed here falls back to the service's own name and description.
export const SERVICE_LEVEL_COPY: Record<string, { title: string; meaning: string; /** The time promise inside meaning; shown bold. */ emphasis: string }> = {
  "Standard Client Support": { title: "Steady Support", meaning: "Ask us anything about your books. We reply within 5 business days.", emphasis: "5 business days" },
  "Priority Client Support": { title: "Fast-Lane Support", meaning: "Skip the wait. We reply to your questions and requests within 2 business days.", emphasis: "2 business days" },
  "Concierge Client Support": { title: "White-Glove Concierge", meaning: "We're on call for you, same day, 24/7, for bookkeeping questions and anything time-sensitive.", emphasis: "same day, 24/7" },
};

// Splits a meaning around its time promise so the caller can bold the middle part.
export function splitServiceLevelMeaning(meaning: string, emphasis: string) {
  const at = meaning.indexOf(emphasis);
  return at < 0 ? null : { before: meaning.slice(0, at), emphasis, after: meaning.slice(at + emphasis.length) };
}

// The name a client sees. Used everywhere the support level is listed (service level box,
// included list, agreement) so one level never appears under two names.
export function serviceLevelTitle(serviceName: string) {
  return SERVICE_LEVEL_COPY[serviceName]?.title ?? serviceName;
}

// Current wording for a support level, looked up by catalog name or display title; else the stored text.
export function serviceLevelDescription(serviceName: string, fallback: string) {
  const entry = SERVICE_LEVEL_COPY[serviceName] ?? Object.values(SERVICE_LEVEL_COPY).find((copy) => copy.title === serviceName);
  return entry?.meaning ?? fallback;
}
