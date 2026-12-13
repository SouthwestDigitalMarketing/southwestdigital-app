import { describe, expect, it } from "vitest";
import {
  applyServiceConfiguration,
  readServiceConfiguration,
} from "./proposalServiceConfiguration";
import { proposalServiceAddOns } from "@/lib/quotes/proposalServices";
import type {
  ProposalAdditionalOption,
  ProposalBonus,
} from "./ProposalCreationWorkspaceDemo";

function assessment() {
  return {
    additionalOptions: [
      {
        id: "reports",
        name: "Reports",
        description: "Details",
        monthlyPrice: 65,
        showInProposal: true,
        archived: false,
        billingCadence: "one-time",
        packageIds: ["maintain", "improve", "grow"],
      },
    ] as ProposalAdditionalOption[],
    bonuses: [] as ProposalBonus[],
    bonusPackageSelections: {},
  };
}
describe("offer-specific service configuration", () => {
  it("turns an included row into an included-bonus add-on card on every package", () => {
    const saved = { ...assessment(), bonuses: [
      { id: "doc-100", name: "Receipt & Invoice Matching", description: "", archived: false, billingCadence: "monthly", defaultPackageIds: ["maintain", "improve", "grow"] },
    ] as ProposalBonus[], bonusPackageSelections: { "doc-100": ["maintain", "improve", "grow"] } as Record<string, ("maintain" | "improve" | "grow")[]> };
    const config = readServiceConfiguration(saved, { id: "doc-100", bonus: saved.bonuses[0] });
    const next = applyServiceConfiguration(saved, "doc-100", { ...config, included: [], optional: ["maintain", "improve", "grow"], price: 230, bonus: true });
    expect(next.bonuses[0]).toMatchObject({ required: true, bonusValue: 230, addOnPrice: 0, defaultPackageIds: [] });
    expect(proposalServiceAddOns(next).find((item) => item.id === "doc-100")).toMatchObject({
      required: true, monthlyPrice: 0, bonusValue: 230, packageIds: ["maintain", "improve", "grow"],
    });
  });
  it("stores an included bonus as required, charged $0, with its value kept for display", () => {
    const saved = assessment();
    saved.additionalOptions[0] = { ...saved.additionalOptions[0], billingCadence: "monthly" };
    const config = readServiceConfiguration(saved, { id: "reports", option: saved.additionalOptions[0] });
    const bonus = applyServiceConfiguration(saved, "reports", { ...config, price: 150, bonus: true });
    expect(bonus.additionalOptions[0]).toMatchObject({ required: true, monthlyPrice: 0, bonusValue: 150 });
    expect(proposalServiceAddOns(bonus)[0]).toMatchObject({ required: true, monthlyPrice: 0, bonusValue: 150 });
    const reopened = readServiceConfiguration(bonus, { id: "reports", option: bonus.additionalOptions[0] });
    expect(reopened).toMatchObject({ bonus: true, required: true, price: 150 });
  });
  it("keeps a required add-on required through an edit, and can turn it off", () => {
    const saved = assessment();
    saved.additionalOptions[0] = { ...saved.additionalOptions[0], billingCadence: "monthly", required: true };
    const row = { id: "reports", option: saved.additionalOptions[0] };
    const config = readServiceConfiguration(saved, row);
    expect(config.required).toBe(true);
    const repriced = applyServiceConfiguration(saved, "reports", { ...config, price: 150 });
    expect(repriced.additionalOptions[0]).toMatchObject({ required: true, monthlyPrice: 150 });
    expect(proposalServiceAddOns(repriced)[0]).toMatchObject({ id: "reports", required: true });
    const optional = applyServiceConfiguration(saved, "reports", { ...config, required: false });
    expect(optional.additionalOptions[0].required).toBeUndefined();
  });
  it("keeps the published service order when editing an existing included row", () => {
    const saved = { ...assessment(), bonuses: [
      { id: "first", name: "First", description: "", archived: false },
      { id: "last", name: "Last", description: "", archived: false },
    ] };
    const config = readServiceConfiguration(saved, { id: "first", bonus: saved.bonuses[0] });
    expect(applyServiceConfiguration(saved, "first", config).bonuses.map((item) => item.id)).toEqual(["first", "last"]);
  });
  it("opens a paid service without changing its saved data", () => {
    const saved = assessment();
    const before = JSON.stringify(saved);
    expect(
      readServiceConfiguration(saved, {
        id: "reports",
        option: saved.additionalOptions[0],
      }),
    ).toMatchObject({
      included: [],
      optional: ["maintain", "improve", "grow"],
      price: 65,
      cadence: "one-time",
    });
    expect(JSON.stringify(saved)).toBe(before);
  });
  it("applies hybrid availability atomically and exposes only the paid lower tier", () => {
    const saved = assessment();
    const config = readServiceConfiguration(saved, {
      id: "reports",
      option: saved.additionalOptions[0],
    });
    const next = applyServiceConfiguration(saved, "reports", {
      ...config,
      included: ["improve", "grow"],
      optional: ["maintain", "improve"],
    });
    expect(next.additionalOptions).toEqual([]);
    expect(next.bonusPackageSelections).toEqual({
      reports: ["improve", "grow"],
    });
    expect(proposalServiceAddOns(next)).toEqual([
      expect.objectContaining({
        monthlyPrice: 65,
        billingCadence: "one-time",
        packageIds: ["maintain"],
      }),
    ]);
    expect(saved.additionalOptions).toHaveLength(1);
  });
  it("preserves saved gaps and exact cadence when applying an unchanged configuration", () => {
    const saved = {
      ...assessment(),
      additionalOptions: [],
      bonuses: [
        {
          id: "support",
          name: "Support",
          description: "",
          archived: false,
          defaultPackageIds: ["maintain", "grow"],
        },
      ] as ProposalBonus[],
    };
    const config = readServiceConfiguration(saved, {
      id: "support",
      bonus: saved.bonuses[0],
    });
    const next = applyServiceConfiguration(saved, "support", config);
    expect(next.bonusPackageSelections).toEqual({
      support: ["maintain", "grow"],
    });
    expect(next.bonuses[0].billingCadence).toBe("one-time");
  });
  it("allows an included service to become optional everywhere without a treatment toggle", () => {
    const saved = {
      ...assessment(),
      additionalOptions: [],
      bonuses: [
        {
          id: "support",
          name: "Support",
          description: "",
          archived: false,
          defaultPackageIds: ["grow"],
        },
      ] as ProposalBonus[],
    };
    const config = readServiceConfiguration(saved, {
      id: "support",
      bonus: saved.bonuses[0],
    });
    const next = applyServiceConfiguration(saved, "support", {
      ...config,
      included: [],
      optional: ["maintain", "improve", "grow"],
      price: 150,
      cadence: "monthly",
    });
    expect(proposalServiceAddOns(next)).toEqual([
      expect.objectContaining({
        monthlyPrice: 150,
        billingCadence: "monthly",
        packageIds: ["maintain", "improve", "grow"],
      }),
    ]);
  });
  it("retains availability and price while hiding and restoring a service", () => {
    const saved = assessment();
    const config = readServiceConfiguration(saved, {
      id: "reports",
      option: saved.additionalOptions[0],
    });
    const hidden = applyServiceConfiguration(saved, "reports", {
      ...config,
      visible: false,
    });
    expect(proposalServiceAddOns(hidden)).toEqual([]);
    const restored = applyServiceConfiguration(hidden, "reports", {
      ...config,
      visible: true,
    });
    expect(proposalServiceAddOns(restored)).toEqual(
      proposalServiceAddOns(saved),
    );
  });
  it.each([-1, NaN, Infinity])("rejects invalid pricing: %s", (price) => {
    const saved = assessment();
    const config = readServiceConfiguration(saved, {
      id: "reports",
      option: saved.additionalOptions[0],
    });
    expect(() =>
      applyServiceConfiguration(saved, "reports", { ...config, price }),
    ).toThrow();
  });
});
