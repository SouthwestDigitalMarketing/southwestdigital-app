type CardService = {
  id: string;
  serviceName: string;
  price: number;
  cleanupPeriodKey?: string;
};

type CardOption<T extends CardService> = {
  name: string;
  recurringRows: T[];
  oneTimeRows: T[];
};

const includedServices = <T extends CardService>(tier: CardOption<T>) => [
  ...tier.recurringRows,
  ...tier.oneTimeRows.filter((row) =>
    row.price === 0 && row.serviceName !== "Onboarding" && !row.cleanupPeriodKey,
  ),
];

/** The same service carries a tier prefix on bonus rows; strip it to compare tiers. */
export function cardServiceKey(row: CardService) {
  return row.id.replace(/^(maintain|improve|grow)-bonus-/, "");
}

// All inclusions share one list, regardless of old saved placement preferences.
// The original rows still determine billing and checkout.
export function pricingCardServices<T extends CardService>(
  option: CardOption<T>,
  lowerTier?: CardOption<T>,
) {
  const lowerServices = new Set(lowerTier ? includedServices(lowerTier).map(cardServiceKey) : []);
  const includedRows = includedServices(option).filter((row) => !lowerServices.has(cardServiceKey(row)));
  return { lowerTierName: lowerTier?.name ?? null, includedRows };
}

/**
 * Services every package includes, shown once above the cards so each card lists
 * only what sets it apart (Tom, 2026-12-12). Support levels never count: each
 * package keeps its own. Fewer than two packages share nothing.
 */
export function sharedIncludedServiceKeys<T extends CardService>(options: CardOption<T>[]): Set<string> {
  if (options.length < 2) return new Set();
  const [first, ...rest] = options.map((option) => new Set(
    includedServices(option)
      .filter((row) => !row.serviceName.endsWith("Client Support"))
      .map(cardServiceKey),
  ));
  return new Set([...first].filter((key) => rest.every((keys) => keys.has(key))));
}
