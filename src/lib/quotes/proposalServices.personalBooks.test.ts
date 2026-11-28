import { describe, expect, it } from "vitest";
import { proposalServiceAddOns, requiredOneTimeAddOnsForTier } from "./proposalServices";

const flatPersonalOption = {
  id: "personal",
  name: "Personal books",
  description: "Books for the family.",
  monthlyPrice: 250,
  showInProposal: true,
  archived: false,
  billingCadence: "monthly" as const,
  packageIds: ["grow", "improve", "maintain"] as const,
};

function householdCompany(id: string) {
  return {
    id,
    name: "Arnett Family",
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
    kind: "household",
  };
}

function businessCompany(id: string) {
  return {
    id,
    name: "Biz Co",
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
  };
}

function assessmentWith(companies: unknown[], additionalOptions: unknown[] = [flatPersonalOption]) {
  return {
    companies,
    additionalOptions,
    bonuses: [],
    bonusPackageSelections: {},
  };
}

describe("spec 09 flat personal-books suppression", () => {
  it("suppresses the content-matched flat option when a household is present", () => {
    const addOns = proposalServiceAddOns(
      assessmentWith([businessCompany("main"), householdCompany("h")]),
    );
    expect(addOns.find((option) => option.id === "personal")).toBeUndefined();
    expect(
      requiredOneTimeAddOnsForTier(
        assessmentWith([businessCompany("main"), householdCompany("h")]),
        ["personal"],
        "maintain",
      ),
    ).toEqual([]);
  });

  it("suppresses a household-as-main proposal too", () => {
    expect(
      proposalServiceAddOns(assessmentWith([householdCompany("h")])),
    ).toEqual([]);
  });

  it("suppresses a role-marked option even when its name differs", () => {
    const roleMarked = {
      id: "flat-fee",
      name: "Family office flat fee",
      monthlyPrice: 250,
      showInProposal: true,
      archived: false,
      billingCadence: "monthly" as const,
      packageIds: ["maintain"] as const,
      role: "personal-books" as const,
    };
    expect(
      proposalServiceAddOns(assessmentWith([householdCompany("h")], [roleMarked])),
    ).toEqual([]);
  });

  it("leaves the legacy flat $250 untouched with no household", () => {
    for (const companies of [[], [businessCompany("main")], undefined]) {
      expect(proposalServiceAddOns(assessmentWith(companies as never))).toEqual([
        expect.objectContaining({ id: "personal", monthlyPrice: 250 }),
      ]);
    }
  });

  it("keeps unrelated options while suppressing the flat one", () => {
    const other = {
      id: "other",
      name: "Personal finance coaching",
      monthlyPrice: 50,
      showInProposal: true,
      archived: false,
      billingCadence: "monthly" as const,
      packageIds: ["maintain"] as const,
    };
    expect(
      proposalServiceAddOns(assessmentWith([householdCompany("h")], [flatPersonalOption, other])),
    ).toEqual([expect.objectContaining({ id: "other", monthlyPrice: 50 })]);
  });

  it("leaves the flat option selectable when the only household is a $0 tag", () => {
    const tag = { ...householdCompany("h"), ownQboFile: false };
    expect(
      proposalServiceAddOns(assessmentWith([businessCompany("main"), tag])),
    ).toEqual([expect.objectContaining({ id: "personal", monthlyPrice: 250 })]);
  });
});

describe("spec 09 round 2 public-path flat personal-books suppression", () => {
  // The public assessment strips `companies`; only the whitelisted
  // `hasHousehold` presence flag crosses. Staff assessments carry `companies`
  // and never need the flag.
  function publicAssessmentWith(hasHousehold: boolean | undefined) {
    return {
      ...(hasHousehold !== undefined ? { hasHousehold } : {}),
      additionalOptions: [flatPersonalOption],
      bonuses: [],
      bonusPackageSelections: {},
    };
  }

  it("suppresses the flat option on the public path exactly like staff", () => {
    const staffIds = proposalServiceAddOns(
      assessmentWith([businessCompany("main"), householdCompany("h")]),
    ).map((option) => option.id);
    const publicIds = proposalServiceAddOns(publicAssessmentWith(true)).map((option) => option.id);
    expect(publicIds).toEqual(staffIds);
    expect(publicIds).not.toContain("personal");
  });

  it("suppresses on the public path for a household-main proposal too", () => {
    expect(proposalServiceAddOns(publicAssessmentWith(true))).toEqual([]);
  });

  it("leaves the legacy flat $250 untouched with no flag, a false flag, or companies present", () => {
    for (const assessment of [publicAssessmentWith(undefined), publicAssessmentWith(false)]) {
      expect(proposalServiceAddOns(assessment)).toEqual([
        expect.objectContaining({ id: "personal", monthlyPrice: 250 }),
      ]);
    }
    // Real rows win over the flag: business-only rows with a stray flag
    // still charge the flat option, so a stale flag can never suppress.
    expect(
      proposalServiceAddOns({ ...publicAssessmentWith(true), companies: [businessCompany("main")] }),
    ).toEqual([expect.objectContaining({ id: "personal", monthlyPrice: 250 })]);
  });
});
