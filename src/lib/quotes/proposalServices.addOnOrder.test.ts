import { describe, expect, it } from "vitest";
import { proposalServiceAddOns } from "./proposalServices";
import { toPublicBookkeepingProposal } from "./publicProposal";
import { sentinelBookkeepingSnapshot } from "./publicProposalSentinel";

const option = (id: string) => ({
  id,
  name: id,
  description: "",
  monthlyPrice: 100,
  showInProposal: true,
  packageIds: ["maintain", "improve", "grow"],
  billingCadence: "monthly",
});
const bonus = (id: string) => ({
  id,
  name: id,
  description: "",
  addOnPrice: 50,
  addOnPackageIds: ["maintain", "improve", "grow"],
  billingCadence: "monthly",
});
const base = {
  additionalOptions: [option("budget"), option("ap")],
  bonuses: [bonus("1099"), bonus("profitability")],
};

describe("staff add-on order", () => {
  it("keeps options-then-bonuses order when no order is set (legacy)", () => {
    expect(proposalServiceAddOns(base).map((item) => item.id)).toEqual(["budget", "ap", "1099", "profitability"]);
  });

  it("follows addOnOrder across options and bonuses", () => {
    const ids = proposalServiceAddOns({ ...base, addOnOrder: ["1099", "profitability", "budget", "ap"] }).map((item) => item.id);
    expect(ids).toEqual(["1099", "profitability", "budget", "ap"]);
  });

  it("puts ids missing from the order after the listed ones, in their old order", () => {
    const ids = proposalServiceAddOns({ ...base, addOnOrder: ["profitability"] }).map((item) => item.id);
    expect(ids).toEqual(["profitability", "budget", "ap", "1099"]);
  });

  it("publishes the order only when it was set", () => {
    const legacy = toPublicBookkeepingProposal(sentinelBookkeepingSnapshot());
    expect("addOnOrder" in legacy.assessment).toBe(false);
    const snapshot = sentinelBookkeepingSnapshot() as Record<string, unknown>;
    const ordered = toPublicBookkeepingProposal({
      ...snapshot,
      assessment: { ...(snapshot.assessment as Record<string, unknown>), addOnOrder: ["b", "a"] },
    });
    expect(ordered.assessment.addOnOrder).toEqual(["b", "a"]);
  });
});
