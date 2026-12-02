import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/lib/tenancy/context", () => ({ withBrandDataTransaction: mocks.transaction }));
vi.mock("@/lib/pipe/contacts", () => ({
  toE164: (raw: string | null | undefined) => (raw ? `+1${raw.replace(/\D/g, "").slice(-10)}` : null),
  samePerson: () => true,
  splitPipeName: (name: string) => name.split(" ") as [string, string],
}));
import { importOpportunities, importUpdate, logActivity, saveDraft, setDraftStatus, setTalkLead } from "./store";
import { opportunitySchema } from "./fields";

const context = { brandId: "brand-a", actorUserId: "user-a" } as never;
const now = new Date("2026-12-02T15:00:00Z");

function fakeTx() {
  return {
    speakingOpportunity: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    speakingActivity: { create: vi.fn() },
    speakingDraft: { updateMany: vi.fn(), create: vi.fn() },
    speakingLead: { upsert: vi.fn(), deleteMany: vi.fn() },
    meetingLead: { findFirst: vi.fn() },
    contact: { findFirst: vi.fn(), create: vi.fn() },
  };
}
let tx: ReturnType<typeof fakeTx>;

beforeEach(() => {
  vi.resetAllMocks();
  tx = fakeTx();
  mocks.transaction.mockImplementation(async (_context, operation) => operation(tx));
});

describe("importUpdate", () => {
  it("takes research fields from the CSV but keeps progress made in SWapp", () => {
    const input = opportunitySchema.parse({ organization: "Rotary", city: "Conroe", status: "researching", nextFollowUp: "2026-12-03", notes: "csv notes", venue: "New venue" });
    const data = importUpdate({ status: "contacted", nextFollowUp: "2026-12-10", notes: "Tom's note", followUpCount: 1 }, input);
    expect(data.venue).toBe("New venue");
    expect(data).not.toHaveProperty("status");
    expect(data).not.toHaveProperty("nextFollowUp");
    expect(data).not.toHaveProperty("notes");
  });
  it("fills progress fields that are still empty", () => {
    const input = opportunitySchema.parse({ organization: "Rotary", nextFollowUp: "2026-12-03", notes: "csv" });
    const data = importUpdate({ status: "researching", nextFollowUp: null, notes: null }, input);
    expect(data.nextFollowUp).toBe("2026-12-03");
    expect(data.notes).toBe("csv");
  });
});

describe("importOpportunities", () => {
  it("matches by id, then organization + city (any case), and adds the rest in the caller's brand", async () => {
    tx.speakingOpportunity.findMany.mockResolvedValue([
      { id: "id-1", organization: "Rotary", city: "Conroe", contactId: null, status: "contacted" },
      { id: "id-2", organization: "BNI Woodlands", city: "The Woodlands", contactId: null, status: "researching" },
    ]);
    tx.contact.findFirst.mockResolvedValue(null);
    tx.speakingOpportunity.create.mockImplementation(async ({ data }) => ({ id: data.id ?? "new", organization: data.organization, city: data.city, contactId: null }));
    const rows = [
      { line: 2, id: "id-1", input: opportunitySchema.parse({ organization: "Rotary Club", city: "Conroe" }) },
      { line: 3, id: null, input: opportunitySchema.parse({ organization: "bni woodlands", city: "the woodlands" }) },
      { line: 4, id: null, input: opportunitySchema.parse({ organization: "Lions", city: "Conroe" }) },
    ];
    expect(await importOpportunities(context, rows, "Tom")).toEqual({ created: 1, updated: 2 });
    expect(tx.speakingOpportunity.findMany.mock.calls[0][0].where).toEqual({ brandId: "brand-a" });
    expect(tx.speakingOpportunity.update.mock.calls.map((call) => call[0].where.id)).toEqual(["id-1", "id-2"]);
    expect(tx.speakingOpportunity.update.mock.calls[0][0].data).not.toHaveProperty("status");
    expect(tx.speakingOpportunity.create.mock.calls[0][0].data).toMatchObject({ brandId: "brand-a", organization: "Lions" });
    expect(tx.contact.create).not.toHaveBeenCalled();
  });
});

describe("logActivity", () => {
  beforeEach(() => {
    tx.speakingOpportunity.findFirst.mockResolvedValue({ id: "o1", followUpCount: 2, contactId: null, organization: "Rotary", contactName: "Pat Chair", contactEmail: "pat@example.org", contactPhone: null });
    tx.contact.findFirst.mockResolvedValue(null);
    tx.contact.create.mockResolvedValue({ id: "c1" });
  });
  const base = { id: "o1", note: null, nextFollowUp: null, nextAction: null, eventDate: null, actor: "Tom", now };

  it("a follow-up counts, stamps today and sets the next day", async () => {
    await logActivity(context, { ...base, kind: "followed_up", nextFollowUp: "2026-12-09" });
    expect(tx.speakingOpportunity.findFirst.mock.calls[0][0].where).toEqual({ id: "o1", brandId: "brand-a" });
    expect(tx.speakingOpportunity.update.mock.calls[0][0].data).toEqual({ status: "contacted", lastContactAt: "2026-12-02", followUpCount: 3, nextFollowUp: "2026-12-09" });
    expect(tx.speakingActivity.create.mock.calls[0][0].data).toMatchObject({ brandId: "brand-a", kind: "followed_up", actor: "Tom" });
  });

  it("booking needs the slot, clears the follow-up and adds the contact to Contacts", async () => {
    await expect(logActivity(context, { ...base, kind: "booked" })).rejects.toThrow(/date/);
    const at = new Date("2026-12-09T18:00:00Z");
    await logActivity(context, { ...base, kind: "booked", eventDate: at });
    const data = tx.speakingOpportunity.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: "booked", eventDate: at, nextFollowUp: null, contact: { connect: { id: "c1" } } });
    expect(tx.contact.create.mock.calls[0][0].data).toMatchObject({ brandId: "brand-a", email: "pat@example.org", company: "Rotary" });
  });

  it("refuses another brand's record", async () => {
    tx.speakingOpportunity.findFirst.mockResolvedValue(null);
    await expect(logActivity(context, { ...base, kind: "note" })).rejects.toThrow(/not found/);
    expect(tx.speakingOpportunity.update).not.toHaveBeenCalled();
  });
});

describe("leads and drafts stay in the brand", () => {
  it("links only a lead of the same brand", async () => {
    tx.speakingOpportunity.findFirst.mockResolvedValue({ id: "o1" });
    tx.meetingLead.findFirst.mockResolvedValue(null);
    await expect(setTalkLead(context, "o1", "lead-of-b", true)).rejects.toThrow(/not found/);
    expect(tx.meetingLead.findFirst.mock.calls[0][0].where).toEqual({ id: "lead-of-b", brandId: "brand-a" });
    expect(tx.speakingLead.upsert).not.toHaveBeenCalled();
  });

  it("editing an approved draft takes the approval back", async () => {
    tx.speakingOpportunity.findFirst.mockResolvedValue({ id: "o1" });
    tx.speakingDraft.updateMany.mockResolvedValue({ count: 1 });
    await saveDraft(context, { opportunityId: "o1", draftId: "d1", toEmail: null, subject: "Hi", body: "Words" });
    expect(tx.speakingDraft.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: "d1", brandId: "brand-a", opportunityId: "o1" },
      data: { status: "draft", approvedAt: null, approvedByUserId: null },
    });
  });

  it("only an approved draft can be marked handed off; approval records who", async () => {
    tx.speakingDraft.updateMany.mockResolvedValue({ count: 1 });
    await setDraftStatus(context, "d1", "handed_off", now);
    expect(tx.speakingDraft.updateMany.mock.calls[0][0].where).toEqual({ id: "d1", brandId: "brand-a", status: { in: ["approved"] } });
    await setDraftStatus(context, "d1", "approved", now);
    expect(tx.speakingDraft.updateMany.mock.calls[1][0].data).toEqual({ status: "approved", approvedAt: now, approvedByUserId: "user-a" });
    tx.speakingDraft.updateMany.mockResolvedValue({ count: 0 });
    await expect(setDraftStatus(context, "d1", "handed_off", now)).rejects.toThrow(/state/);
  });
});

describe("nothing in Speaking sends", () => {
  it("no Speaking file imports mail, SMS or Quo code", () => {
    const root = join(__dirname, "../../..");
    const dirs = ["src/lib/speaking", "src/app/(app)/speaking", "src/app/(app)/speaking/opportunities", "src/app/(app)/speaking/opportunities/[id]", "src/app/(app)/speaking/calendar", "src/app/(app)/speaking/results", "src/app/api/speaking", "src/app/api/speaking/feed/[token]"];
    const sources = dirs.flatMap((dir) => readdirSync(join(root, dir)).filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".test.ts")).map((name) => readFileSync(join(root, dir, name), "utf8")));
    expect(sources.length).toBeGreaterThan(10);
    for (const source of sources) {
      expect(source).not.toMatch(/from "@\/lib\/(email|emailConnections|quo|phone|notifications)/);
      expect(source).not.toMatch(/nodemailer|sendMail|sendEmail|sendSms/i);
    }
  });
});
