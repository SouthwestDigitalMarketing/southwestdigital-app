import { describe, expect, it } from "vitest";
import {
  HOUSEHOLD_SCOPE_EXCLUSION_LINE,
  HOUSEHOLD_SCOPE_LINES,
  householdScopeDescription,
} from "./companyBundle";
import { agreementWhatsIncluded } from "./proposalServices";
import {
  collectPromiseFieldsFromAssessment,
  scanPromiseRisks,
} from "./promiseCheck";
import { supportCopyForPublish } from "./serviceLevels";

const bonuses = [
  { id: "monthly-bookkeeping", name: "Monthly Bookkeeping", description: "Books done monthly.", defaultPackageIds: ["grow"] },
];

function household(id: string, name: string) {
  return {
    id,
    name,
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
    kind: "household",
  };
}

function business(id: string, name: string) {
  return {
    id,
    name,
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
  };
}

describe("spec 09 agreement WHAT'S INCLUDED household sections", () => {
  it("appends one personal-books section per household after the included services", () => {
    const items = agreementWhatsIncluded(
      {
        bonuses,
        companies: [business("main", "Biz Co"), household("h", "Arnett Family")],
      },
      "grow",
    );
    expect(items).toEqual([
      { name: "Monthly Bookkeeping", description: "Books done monthly." },
      {
        name: "Personal books — Arnett Family",
        description: householdScopeDescription(),
      },
    ]);
  });

  it("carries the fixed scope lines and the explicit exclusion line", () => {
    const items = agreementWhatsIncluded({ bonuses: [], companies: [household("h", "Arnett Family")] }, "grow");
    expect(items).toEqual([
      {
        name: "Personal books — Arnett Family",
        description: expect.stringContaining("Personal tax preparation is not included."),
      },
    ]);
    for (const line of HOUSEHOLD_SCOPE_LINES) {
      expect(items?.[0].description).toContain(line);
    }
    expect(items?.[0].description).toContain(HOUSEHOLD_SCOPE_EXCLUSION_LINE);
  });

  it("returns a household item for a household main-only proposal with no bonuses", () => {
    const items = agreementWhatsIncluded({ bonuses: [], companies: [household("h", "Solo Family")] }, "maintain");
    expect(items).toEqual([
      { name: "Personal books — Solo Family", description: householdScopeDescription() },
    ]);
  });

  it("adds no household section for a tag-only household with no priced row", () => {
    // Spec 09 round 3: business main + $0 shared-file household tag (no
    // bundle, no proposal scope) must not gain an agreement section either.
    const tagOnly = {
      bonuses,
      companies: [
        business("main", "Biz Co"),
        { ...household("h", "Arnett Family"), ownQboFile: false },
      ],
    };
    expect(agreementWhatsIncluded(tagOnly, "grow")).toEqual([
      { name: "Monthly Bookkeeping", description: "Books done monthly." },
    ]);
    // No bonuses either: null, exactly like a business-only tag proposal.
    expect(agreementWhatsIncluded({ bonuses: [], companies: tagOnly.companies }, "grow")).toBeNull();
  });

  it("leaves business-only output exactly as before", () => {
    const assessment = { bonuses, companies: [business("main", "Biz Co")] };
    expect(agreementWhatsIncluded(assessment, "grow")).toEqual([
      { name: "Monthly Bookkeeping", description: "Books done monthly." },
    ]);
    expect(agreementWhatsIncluded(assessment, "maintain")).toBeNull();
    expect(agreementWhatsIncluded({}, "grow")).toBeNull();
  });

  it("carries the same household section under the frozen support copy", () => {
    const items = agreementWhatsIncluded(
      { bonuses, companies: [household("h", "Arnett Family")] },
      "grow",
      supportCopyForPublish(),
    );
    expect(items?.at(-1)).toEqual({
      name: "Personal books — Arnett Family",
      description: householdScopeDescription(),
    });
  });
});

describe("spec 09 promise scanner ignores fixed household copy", () => {
  it("flags none of the household scope wording", () => {
    const hits = scanPromiseRisks([
      { where: "Household scope (code copy)", text: householdScopeDescription() },
      { where: "Household section (code copy)", text: "Personal books — Arnett Family" },
    ]);
    expect(hits).toEqual([]);
  });

  it("collects only staff free text, never household code copy", () => {
    const fields = collectPromiseFieldsFromAssessment({
      introHeadline: "Books for the Arnett family",
      introBody: "",
      bonuses: [],
      additionalOptions: [],
      companies: [business("main", "Biz Co"), household("h", "Arnett Family")],
    });
    expect(fields).toEqual([{ where: "Intro headline", text: "Books for the Arnett family" }]);
    expect(JSON.stringify(fields)).not.toContain("Personal books —");
  });
});
