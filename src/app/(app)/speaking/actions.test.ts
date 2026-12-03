import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), revalidate: vi.fn(),
  saveOpportunity: vi.fn(), importOpportunities: vi.fn(), logActivity: vi.fn(), saveDraft: vi.fn(),
  setDraftStatus: vi.fn(), setTalkLead: vi.fn(), saveSettings: vi.fn(),
}));
vi.mock("@/lib/brands/staff", () => ({ requireStaffBrandOrThrow: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/speaking/store", () => ({
  saveOpportunity: mocks.saveOpportunity, importOpportunities: mocks.importOpportunities, logActivity: mocks.logActivity,
  saveDraft: mocks.saveDraft, setDraftStatus: mocks.setDraftStatus, setTalkLead: mocks.setTalkLead, saveSettings: mocks.saveSettings,
}));
import {
  importCsvAction, logActivityAction, saveDraftAction, saveOpportunityAction, saveSettingsAction, setDraftStatusAction,
} from "./actions";

const context = { brandId: "brand-a", actorUserId: "user-a" };
const asTom = { dataContext: context, session: { user: { name: "Tom", email: "thomas@bookkeepingconroe.com" } } };
const asStaff = { dataContext: context, session: { user: { name: "Helper", email: "helper@example.com" } } };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue(asTom);
  mocks.saveOpportunity.mockResolvedValue("o1");
  mocks.importOpportunities.mockResolvedValue({ created: 1, updated: 0 });
});

describe("Speaking actions (mocks, no database)", () => {
  it("require staff before touching anything", async () => {
    mocks.auth.mockRejectedValue(new Error("Unauthorized"));
    await expect(saveOpportunityAction(null, { organization: "A" })).rejects.toThrow("Unauthorized");
    await expect(importCsvAction("organization\nA")).rejects.toThrow("Unauthorized");
    await expect(setDraftStatusAction("d1", "approved")).rejects.toThrow("Unauthorized");
    expect(mocks.saveOpportunity).not.toHaveBeenCalled();
    expect(mocks.setDraftStatus).not.toHaveBeenCalled();
  });

  it("save uses the session's brand and validates fields", async () => {
    expect(await saveOpportunityAction(null, { organization: "Rotary", status: "researching", brandId: "brand-b" })).toEqual({ id: "o1" });
    const [ctx, id, input, actor] = mocks.saveOpportunity.mock.calls[0];
    expect(ctx).toBe(context);
    expect(id).toBeNull();
    expect(input).not.toHaveProperty("brandId");
    expect(actor).toBe("Tom");
    expect(await saveOpportunityAction(null, { organization: "" })).toHaveProperty("error");
  });

  it("previews by default (dry run) and reports skipped rows", async () => {
    const result = await importCsvAction("organization,status\nRotary,researching\nBad,maybe\n");
    expect(result).toMatchObject({ report: { created: 1, updated: 0 }, problems: [{ line: 3, organization: "Bad" }] });
    expect(mocks.importOpportunities.mock.calls[0][1]).toHaveLength(1);
    expect(mocks.importOpportunities.mock.calls[0][3]).toEqual({ dryRun: true });
  });

  it("saves only when asked with dryRun false", async () => {
    await importCsvAction("organization\nRotary\n", false);
    expect(mocks.importOpportunities.mock.calls[0][3]).toEqual({ dryRun: false });
  });

  it("booking from the log needs a real date", async () => {
    expect(await logActivityAction({ id: "o1", kind: "booked", note: "", nextFollowUp: "", nextAction: "", eventDate: "soon" })).toEqual({ error: "Check the talk date and time." });
    expect(await logActivityAction({ id: "o1", kind: "booked", note: "", nextFollowUp: "", nextAction: "", eventDate: "2026-12-09T12:00" })).toEqual({});
    expect(mocks.logActivity.mock.calls[0][1].eventDate.toISOString()).toBe("2026-12-09T18:00:00.000Z");
  });

  it("only Tom's accounts can approve a draft; anyone on staff can draft or discard", async () => {
    mocks.auth.mockResolvedValue(asStaff);
    expect(await setDraftStatusAction("d1", "approved")).toEqual({ error: "Only Tom can approve a draft." });
    expect(mocks.setDraftStatus).not.toHaveBeenCalled();
    expect(await setDraftStatusAction("d1", "discarded")).toEqual({});
    expect(await saveDraftAction({ opportunityId: "o1", draftId: "", toEmail: "", subject: "Hello", body: "Words" })).toEqual({});
    mocks.auth.mockResolvedValue(asTom);
    expect(await setDraftStatusAction("d1", "approved")).toEqual({});
    expect(mocks.setDraftStatus.mock.calls.at(-1)?.slice(0, 3)).toEqual([context, "d1", "approved"]);
  });

  it("settings: weekly target and https booking link only", async () => {
    expect(await saveSettingsAction({ weeklyTarget: 2 })).toEqual({});
    expect(await saveSettingsAction({ bookingUrl: "http://cal.com/x" })).toHaveProperty("error");
    expect(await saveSettingsAction({ weeklyTarget: -1 })).toHaveProperty("error");
  });
});

describe("quoDialLink", () => {
  it("dials from the Real Estate Bookkeeper Quo line, any phone format", async () => {
    const { quoDialLink } = await import("./format");
    expect(quoDialLink("713.467.5900")).toBe("openphone://dial?number=7134675900&from=8882708119&action=call");
    expect(quoDialLink("+1 (936) 756-6644")).toBe("openphone://dial?number=9367566644&from=8882708119&action=call");
    expect(quoDialLink("ext 12")).toBeNull();
  });
});
