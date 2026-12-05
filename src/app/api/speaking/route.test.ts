import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), resolveBrand: vi.fn(), createContext: vi.fn(),
  list: vi.fn(), settings: vi.fn(), drafts: vi.fn(), importRows: vi.fn(), log: vi.fn(), saveDraft: vi.fn(), setDraftStatus: vi.fn(),
  get: vi.fn(), save: vi.fn(), saveNeeds: vi.fn(), research: vi.fn(), presentations: vi.fn(), savePresentation: vi.fn(),
}));
vi.mock("@/lib/pipe/contacts", () => {
  class PipeBrandError extends Error {}
  return { PipeBrandError, authenticatePipeRequest: mocks.auth, resolveBrand: mocks.resolveBrand };
});
vi.mock("@/lib/simpleRateLimit", () => ({ checkRateLimit: () => ({ allowed: true, remaining: 1 }) }));
vi.mock("@/lib/tenancy/context", () => ({ createBrandDataContext: mocks.createContext }));
vi.mock("@/lib/speaking/store", () => ({
  listOpportunities: mocks.list, getSettings: mocks.settings, listDrafts: mocks.drafts, importOpportunities: mocks.importRows,
  logActivity: mocks.log, saveDraft: mocks.saveDraft, setDraftStatus: mocks.setDraftStatus,
  getOpportunity: mocks.get, saveOpportunity: mocks.save, saveNeeds: mocks.saveNeeds, addContactResearch: mocks.research,
  listPresentations: mocks.presentations, savePresentation: mocks.savePresentation,
}));
import { GET, POST } from "./route";

const post = (body: unknown) => new Request("http://x/api/speaking", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockReturnValue({ ok: true, actorUserId: "donna-user" });
  mocks.resolveBrand.mockResolvedValue({ id: "brand-a", slug: "bookkeeping-conroe" });
  mocks.createContext.mockImplementation((input) => input);
  mocks.importRows.mockResolvedValue({ created: 2, updated: 0 });
  mocks.settings.mockResolvedValue({ weeklyTarget: 2 });
  mocks.list.mockResolvedValue([]);
});

describe("/api/speaking (Donna, pipe token)", () => {
  it("lists and saves presentations in the named brand; brandId in the body is ignored", async () => {
    mocks.presentations.mockResolvedValue([{ id: "p1", title: "Rental books" }]);
    const listed = await GET(new Request("http://x/api/speaking?brand=bookkeeping-conroe&view=presentations", { headers: { authorization: "Bearer t" } }));
    expect(await listed.json()).toEqual({ presentations: [{ id: "p1", title: "Rental books" }] });
    mocks.savePresentation.mockResolvedValue("p2");
    const saved = await POST(post({ brand: "bookkeeping-conroe", op: "presentation", title: "Ready to Sell?", topic: "succession", slides_url: "https://example.org/deck", brandId: "brand-b" }));
    expect(await saved.json()).toEqual({ ok: true, id: "p2" });
    const [context, id, input] = mocks.savePresentation.mock.calls[0];
    expect(context).toEqual({ brandId: "brand-a", actorUserId: "donna-user" });
    expect(id).toBeNull();
    expect(input).toMatchObject({ title: "Ready to Sell?", topic: "succession", slidesUrl: "https://example.org/deck", status: "draft" });
    expect(input).not.toHaveProperty("brandId");
    const bad = await POST(post({ brand: "bookkeeping-conroe", op: "presentation", title: "" }));
    expect(bad.status).toBe(400);
  });

  it("answers 401 / 503 / 400 without touching data", async () => {
    mocks.auth.mockReturnValue({ ok: false, status: 401 });
    expect((await GET(new Request("http://x/api/speaking?brand=b"))).status).toBe(401);
    mocks.auth.mockReturnValue({ ok: false, status: 503 });
    expect((await POST(post({ brand: "b", op: "upsert", rows: [] }))).status).toBe(503);
    mocks.auth.mockReturnValue({ ok: true, actorUserId: "u" });
    expect((await GET(new Request("http://x/api/speaking"))).status).toBe(400);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.importRows).not.toHaveBeenCalled();
  });

  it("scopes every call to the named brand with the pipe actor", async () => {
    await GET(new Request("http://x/api/speaking?brand=bookkeeping-conroe"));
    expect(mocks.resolveBrand).toHaveBeenCalledWith("bookkeeping-conroe");
    expect(mocks.createContext).toHaveBeenCalledWith({ brandId: "brand-a", actorUserId: "donna-user" });
    expect(mocks.list.mock.calls[0][0]).toEqual({ brandId: "brand-a", actorUserId: "donna-user" });
  });

  it("dry_run: true passes through, so Donna can preview without saving", async () => {
    await POST(post({ brand: "bookkeeping-conroe", op: "upsert", dry_run: true, rows: [{ organization: "Silver Fox Advisors" }] }));
    expect(mocks.importRows.mock.calls[0][3]).toEqual({ dryRun: true });
  });

  it("upserts snake_case rows and reports bad ones", async () => {
    const response = await POST(post({ brand: "bookkeeping-conroe", op: "upsert", rows: [
      { organization: "Rotary", next_follow_up: "2026-12-03", priority: 1 },
      { organization: "Lions", status: "booked" },
      { organization: "Kiwanis", id: "5f0c9a7e-1b2c-4d3e-8f90-123456789abc" },
    ] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ created: 2, updated: 0, problems: [{ index: 1, error: "A booked talk needs its date and time." }] });
    expect(mocks.importRows.mock.calls[0][3]).toEqual({ dryRun: false });
    const rows = mocks.importRows.mock.calls[0][1];
    expect(rows[0].input).toMatchObject({ organization: "Rotary", nextFollowUp: "2026-12-03", priority: 1 });
    expect(rows[1].id).toBe("5f0c9a7e-1b2c-4d3e-8f90-123456789abc");
    expect(mocks.importRows.mock.calls[0][2]).toBe("Donna");
  });

  it("logs activity and marks a draft handed off; unknown ops are refused", async () => {
    expect((await POST(post({ brand: "b", op: "activity", id: "o1", kind: "followed_up", next_follow_up: "2026-12-09" }))).status).toBe(200);
    expect(mocks.log.mock.calls[0][1]).toMatchObject({ id: "o1", kind: "followed_up", nextFollowUp: "2026-12-09", actor: "Donna" });
    expect((await POST(post({ brand: "b", op: "activity", id: "o1", kind: "booked", event_date: "whenever" }))).status).toBe(400);
    expect((await POST(post({ brand: "b", op: "handed_off", draft_id: "d1" }))).status).toBe(200);
    expect(mocks.setDraftStatus.mock.calls[0].slice(1, 3)).toEqual(["d1", "handed_off"]);
    expect((await POST(post({ brand: "b", op: "approve", draft_id: "d1" }))).status).toBe(400);
  });

  it("Donna can propose a draft but cannot approve one", async () => {
    expect((await POST(post({ brand: "b", op: "draft", opportunity_id: "o1", to: "pat@example.org", subject: "Speaker for January?", body: "Hi Pat" }))).status).toBe(200);
    expect(mocks.saveDraft.mock.calls[0][1]).toEqual({ opportunityId: "o1", draftId: null, toEmail: "pat@example.org", subject: "Speaker for January?", body: "Hi Pat" });
    expect(mocks.setDraftStatus).not.toHaveBeenCalled();
  });
});

describe("op edit", () => {
  it("changes only the given fields and keeps the rest, including dates and the introducer", async () => {
    mocks.get.mockResolvedValue({
      id: "sf", organization: "Silver Fox Advisors - Lunch & Learns", category: "professional", city: "Houston", status: "researching",
      priority: 1, region: "houston", notes: "Backup talk: AI. Office: 1321 Antoine Dr", nextFollowUp: "2026-12-03", followUpCount: 0,
      leadsGenerated: 0, clientsWon: 0, nextEventAt: new Date("2026-12-06T00:00:00.000Z"), introducedById: "gv", contact: { id: "c", name: "David" },
    });
    const response = await POST(post({ brand: "bookkeeping-conroe", op: "edit", id: "sf", fields: { notes: "Office: 1321 Antoine Dr" } }));
    expect(response.status).toBe(200);
    const [, id, input] = mocks.save.mock.calls[0];
    expect(id).toBe("sf");
    expect(input).toMatchObject({ notes: "Office: 1321 Antoine Dr", priority: 1, region: "houston", nextFollowUp: "2026-12-03", introducedBy: "gv" });
    expect(input.nextEventAt.toISOString()).toBe("2026-12-06T00:00:00.000Z");
  });
  it("404-style 409 when the record is not in the brand", async () => {
    mocks.get.mockResolvedValue(null);
    expect((await POST(post({ brand: "b", op: "edit", id: "x", fields: { notes: "" } }))).status).toBe(409);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe("op needs and contact_research", () => {
  it("saves only the known answers, trimmed, with the source", async () => {
    const response = await POST(post({ brand: "b", op: "needs", id: "sf", source: "Call 2026-12-04", needs: { members: " Owners, ~40 ", struggles: "", bogus: "x" } }));
    expect(response.status).toBe(200);
    expect(mocks.saveNeeds.mock.calls[0].slice(1)).toEqual(["sf", { members: "Owners, ~40" }, "Call 2026-12-04"]);
  });
  it("research text goes to the named Speaking contact; a missing one is a 409", async () => {
    await POST(post({ brand: "b", op: "contact_research", contact_id: "c1", text: "Former CFO" }));
    expect(mocks.research.mock.calls[0].slice(1, 3)).toEqual(["c1", "Former CFO"]);
    mocks.research.mockRejectedValue(new Error("That Speaking contact was not found."));
    expect((await POST(post({ brand: "b", op: "contact_research", contact_id: "c2", text: "x" }))).status).toBe(409);
  });
});
