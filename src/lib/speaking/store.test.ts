import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/lib/tenancy/context", () => ({ withBrandDataTransaction: mocks.transaction }));
vi.mock("@/lib/pipe/contacts", () => ({
  toE164: (raw: string | null | undefined) => (raw ? `+1${raw.replace(/\D/g, "").slice(-10)}` : null),
  samePerson: (a: string | null, b: string | null) => !a || !b || a.toLowerCase().split(" ")[0] === b.toLowerCase().split(" ")[0],
  splitPipeName: (name: string) => name.split(" ") as [string, string],
}));
import {
  findOrganizer, importOpportunities, importUpdate, logActivity, organizerCompany, placeholderName, researchedPerson, saveDraft, setDraftStatus, setTalkLead, savePresentation,
} from "./store";
import { opportunitySchema, presentationSchema } from "./fields";

const context = { brandId: "brand-a", actorUserId: "user-a" } as never;
const now = new Date("2026-12-02T15:00:00Z");

function fakeTx() {
  return {
    speakingOpportunity: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    speakingActivity: { create: vi.fn() },
    speakingDraft: { updateMany: vi.fn(), create: vi.fn() },
    speakingLead: { upsert: vi.fn(), deleteMany: vi.fn() },
    meetingLead: { findFirst: vi.fn() },
    contact: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    contactTag: { upsert: vi.fn() },
    speakingPresentation: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    contactTagLink: { upsert: vi.fn() },
  };
}
let tx: ReturnType<typeof fakeTx>;

beforeEach(() => {
  vi.resetAllMocks();
  tx = fakeTx();
  mocks.transaction.mockImplementation(async (_context, operation) => operation(tx));
  tx.contact.findMany.mockResolvedValue([]);
  tx.contactTag.upsert.mockResolvedValue({ id: "tag-speaking" });
  let n = 0;
  tx.contact.create.mockImplementation(async ({ data }) => ({ id: `c${(n += 1)}`, secondaryEmail: null, businessEmail: null, personalEmail: null, ...data }));
});

const known = (fields: Record<string, unknown>) => ({
  id: "k1", name: "Someone", email: null, secondaryEmail: null, businessEmail: null, personalEmail: null,
  phoneE164: null, phoneNumber: null, company: null, notes: null, ...fields,
});

describe("findOrganizer", () => {
  const silverFox = { organization: "Silver Fox Advisors - Lunch & Learns", contactName: null, contactEmail: null, contactPhone: "713.467.5900" };
  it("matches email in any of the four fields, case-insensitively", () => {
    const hit = findOrganizer([known({ id: "a", personalEmail: "Pat@Example.org" })], { organization: "Rotary", contactEmail: "pat@example.org" });
    expect(hit).toMatchObject({ result: "matched", contactId: "a", via: "email" });
  });
  it("two Contacts with the same email is for a person to pick", () => {
    const hit = findOrganizer([known({ id: "a", email: "x@y.org", name: "A" }), known({ id: "b", email: "x@y.org", name: "B" })], { organization: "Rotary", contactEmail: "x@y.org" });
    expect(hit).toMatchObject({ result: "ambiguous", contactId: null });
    expect(hit.note).toContain("2 Contacts");
  });
  it("matches a phone, and an unnamed row takes the office line's Contact", () => {
    expect(findOrganizer([known({ id: "sf", phoneE164: "+17134675900" })], silverFox)).toMatchObject({ result: "matched", contactId: "sf", via: "phone" });
  });
  it("finds the placeholder made for the same organization's office line", () => {
    const placeholder = known({ id: "p", name: placeholderName(silverFox.organization), company: "Silver Fox Advisors" });
    expect(findOrganizer([placeholder], { ...silverFox, contactPhone: null, organization: "Silver Fox Advisors - CEO Roundtables" })).toMatchObject({ result: "matched", contactId: "p", via: "name" });
  });
  it("nothing fits: none", () => {
    expect(findOrganizer([known({ email: "other@x.org" })], silverFox)).toEqual({ result: "none", contactId: null, name: null });
  });
});

describe("researchedPerson", () => {
  it("keeps one person, with the bracketed part as the role", () => {
    expect(researchedPerson("Graeme Ward (Owner/President); Jim Robertson (contract facilitator)")).toEqual({ name: "Graeme Ward", role: "Owner/President" });
    expect(researchedPerson("Emily Hilton (staff liaison, may be dated)")).toEqual({ name: "Emily Hilton", role: "staff liaison, may be dated" });
    expect(researchedPerson("Jennifer O'Neal")).toEqual({ name: "Jennifer O'Neal", role: null });
    expect(researchedPerson("Unknown Speaker Booker - X")).toBeNull();
    expect(researchedPerson("")).toBeNull();
  });
});

describe("organizer names", () => {
  it("company is the part before the dash; the placeholder never invents a person", () => {
    expect(organizerCompany("Silver Fox Advisors - Lunch & Learns")).toBe("Silver Fox Advisors");
    expect(organizerCompany("Rotary Club of Conroe")).toBe("Rotary Club of Conroe");
    expect(placeholderName("Silver Fox Advisors - Lunch & Learns")).toBe("Unknown Speaker Booker - Silver Fox Advisors");
  });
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
    tx.speakingOpportunity.create.mockImplementation(async ({ data }) => ({ id: data.id ?? "new", organization: data.organization, city: data.city, contactId: null }));
    const rows = [
      { line: 2, id: "id-1", input: opportunitySchema.parse({ organization: "Rotary Club", city: "Conroe" }) },
      { line: 3, id: null, input: opportunitySchema.parse({ organization: "bni woodlands", city: "the woodlands" }) },
      { line: 4, id: null, input: opportunitySchema.parse({ organization: "Lions", city: "Conroe" }) },
    ];
    const report = await importOpportunities(context, rows, "Tom");
    expect(report).toMatchObject({ dryRun: false, created: 1, updated: 2, contacts: { none: 3 } });
    expect(tx.speakingOpportunity.findMany.mock.calls[0][0].where).toEqual({ brandId: "brand-a" });
    expect(tx.contact.findMany.mock.calls[0][0].where).toEqual({ brandId: "brand-a", isActive: true });
    expect(tx.speakingOpportunity.update.mock.calls.map((call) => call[0].where.id)).toEqual(["id-1", "id-2"]);
    expect(tx.speakingOpportunity.update.mock.calls[0][0].data).not.toHaveProperty("status");
    expect(tx.speakingOpportunity.create.mock.calls[0][0].data).toMatchObject({ brandId: "brand-a", organization: "Lions" });
    expect(tx.contact.create).not.toHaveBeenCalled();
  });

  it("adds each organizer once, tagged Speaking; rows sharing a phone share the Contact", async () => {
    tx.speakingOpportunity.findMany.mockResolvedValue([]);
    tx.speakingOpportunity.create.mockImplementation(async ({ data }) => ({ id: `o-${data.organization}`, organization: data.organization, city: null, contactId: data.contactId }));
    const rows = [
      { line: 2, id: null, input: opportunitySchema.parse({ organization: "Greater Houston REIA - Landlord Focus Group", contactPhone: "(210) 405-8310", sourceUrl: "https://example.org/a" }) },
      { line: 3, id: null, input: opportunitySchema.parse({ organization: "Greater Houston REIA - Bay Area Focus Group", contactPhone: "210.405.8310" }) },
      { line: 4, id: null, input: opportunitySchema.parse({ organization: "Rotary", contactName: "Pat Chair", contactEmail: "pat@example.org" }) },
    ];
    const report = await importOpportunities(context, rows, "Donna", { now });
    expect(report.contacts).toMatchObject({ created: 2, matched: 1 });
    expect(tx.contact.create).toHaveBeenCalledTimes(2);
    expect(tx.contact.create.mock.calls[0][0].data).toMatchObject({
      brandId: "brand-a", name: "Unknown Speaker Booker - Greater Houston REIA", firstName: null, lastName: null,
      company: "Greater Houston REIA", phoneE164: "+12104058310", notes: "Speaking 2026-12-02: Greater Houston REIA - Landlord Focus Group (https://example.org/a)",
    });
    expect(tx.speakingOpportunity.create.mock.calls.map((call) => call[0].data.contactId)).toEqual(["c1", "c1", "c2"]);
    expect(tx.contactTag.upsert.mock.calls[0][0]).toMatchObject({ where: { brandId_key: { brandId: "brand-a", key: "speaking" } }, create: { kind: "CUSTOM", label: "Speaking" } });
    expect(tx.contactTagLink.upsert).toHaveBeenCalledTimes(3);
  });

  it("a matched Contact only gets empty fields filled, never overwritten", async () => {
    tx.speakingOpportunity.findMany.mockResolvedValue([]);
    tx.contact.findMany.mockResolvedValue([known({ id: "giorgio", name: "Pat Chair", email: "pat@example.org", phoneNumber: "555", company: "Old Co", notes: "Met at lunch" })]);
    tx.contact.update.mockImplementation(async ({ data }) => known({ id: "giorgio", ...data }));
    tx.speakingOpportunity.create.mockResolvedValue({ id: "o1", organization: "Rotary", city: null, contactId: "giorgio" });
    await importOpportunities(context, [{ line: 2, id: null, input: opportunitySchema.parse({ organization: "Rotary", contactName: "Pat Chair", contactEmail: "PAT@example.org", contactPhone: "936-555-0100" }) }], "Donna", { now });
    const data = tx.contact.update.mock.calls[0][0].data;
    expect(data).toEqual({ phoneE164: "+19365550100", phoneNumber: "555", notes: "Met at lunch\nSpeaking 2026-12-02: Rotary" });
    expect(tx.contact.create).not.toHaveBeenCalled();
  });

  it("links the introducer by Contact name and reports one it cannot find", async () => {
    tx.speakingOpportunity.findMany.mockResolvedValue([]);
    tx.contact.findMany.mockResolvedValue([known({ id: "gv", name: "Giorgio Villani" })]);
    tx.speakingOpportunity.create.mockImplementation(async ({ data }) => ({ id: "o", organization: data.organization, city: null, contactId: null }));
    const report = await importOpportunities(context, [
      { line: 2, id: null, input: opportunitySchema.parse({ organization: "Silver Fox Advisors", introducedBy: "giorgio villani" }) },
      { line: 3, id: null, input: opportunitySchema.parse({ organization: "Rotary", introducedBy: "Nobody Known" }) },
    ], "Donna", { now });
    expect(tx.speakingOpportunity.create.mock.calls[0][0].data).toMatchObject({ introducedById: "gv" });
    expect(tx.speakingOpportunity.create.mock.calls[0][0].data).not.toHaveProperty("introducedBy");
    expect(report.rows[0].introducedBy).toBe("Giorgio Villani");
    expect(report.rows[1].problem).toMatch(/no Contact found/);
  });

  it("a placeholder organizer takes the real name once research finds one; a real name is never replaced", async () => {
    tx.speakingOpportunity.findMany.mockResolvedValue([
      { id: "sf", organization: "Silver Fox Advisors - Lunch & Learns", city: "Houston", contactId: "p1", status: "researching" },
      { id: "ro", organization: "Rotary", city: "Conroe", contactId: "r1", status: "researching" },
    ]);
    tx.contact.findMany.mockResolvedValue([
      known({ id: "p1", name: "Unknown Speaker Booker - Silver Fox Advisors" }),
      known({ id: "r1", name: "Pat Chair" }),
    ]);
    tx.contact.update.mockImplementation(async ({ data }) => known({ id: "p1", ...data }));
    const report = await importOpportunities(context, [
      { line: 2, id: "sf", input: opportunitySchema.parse({ organization: "Silver Fox Advisors - Lunch & Learns", city: "Houston", contactName: "David Neuberger" }) },
      { line: 3, id: "ro", input: opportunitySchema.parse({ organization: "Rotary", city: "Conroe", contactName: "Someone Else" }) },
    ], "Tom", { now });
    expect(tx.contact.update).toHaveBeenCalledTimes(1);
    expect(tx.contact.update.mock.calls[0][0]).toEqual({ where: { id: "p1" }, data: { name: "David Neuberger", firstName: "David", lastName: "Neuberger" }, select: expect.any(Object) });
    expect(report.rows.map((row) => row.organizer.name)).toEqual(["David Neuberger", "Pat Chair"]);
  });

  it("a dry run does everything, reports it, and rolls it all back", async () => {
    let committed = true;
    mocks.transaction.mockImplementation(async (_context, operation) => {
      try { return await operation(tx); } catch (error) { committed = false; throw error; }
    });
    tx.speakingOpportunity.findMany.mockResolvedValue([]);
    tx.speakingOpportunity.create.mockImplementation(async ({ data }) => ({ id: "o", organization: data.organization, city: null, contactId: data.contactId }));
    const report = await importOpportunities(context, [{ line: 2, id: null, input: opportunitySchema.parse({ organization: "Silver Fox Advisors - Lunch & Learns", contactPhone: "713.467.5900" }) }], "Tom", { dryRun: true, now });
    expect(committed).toBe(false);
    expect(report).toMatchObject({ dryRun: true, created: 1, contacts: { created: 1 } });
    expect(report.rows[0].organizer).toMatchObject({ result: "created", name: "Unknown Speaker Booker - Silver Fox Advisors" });
  });
});

describe("logActivity", () => {
  beforeEach(() => {
    tx.speakingOpportunity.findFirst.mockResolvedValue({ id: "o1", followUpCount: 2, contactId: null, organization: "Rotary", contactName: "Pat Chair", contactEmail: "pat@example.org", contactPhone: null });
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

  it("they replied moves the record to Talking; reaching out again never moves it back", async () => {
    await logActivity(context, { ...base, kind: "replied" });
    expect(tx.speakingOpportunity.update.mock.calls[0][0].data).toMatchObject({ status: "talking", lastContactAt: "2026-12-02" });
    tx.speakingOpportunity.findFirst.mockResolvedValue({ id: "o1", status: "talking", followUpCount: 1, contactId: "c9", organization: "Rotary", contactName: null, contactEmail: null, contactPhone: null });
    await logActivity(context, { ...base, kind: "followed_up" });
    expect(tx.speakingOpportunity.update.mock.calls[1][0].data).not.toHaveProperty("status");
    expect(tx.speakingOpportunity.update.mock.calls[1][0].data).toMatchObject({ followUpCount: 2 });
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

describe("savePresentation", () => {
  const talk = presentationSchema.parse({ title: "Ready to Sell?", topic: "succession" });
  it("updates a talk with the same title instead of adding it twice", async () => {
    tx.speakingPresentation.findFirst.mockResolvedValue({ id: "p1" });
    expect(await savePresentation(context, null, talk)).toBe("p1");
    expect(tx.speakingPresentation.findFirst.mock.calls[0][0].where).toEqual({ brandId: "brand-a", title: { equals: "Ready to Sell?", mode: "insensitive" } });
    expect(tx.speakingPresentation.create).not.toHaveBeenCalled();
  });
  it("adds a new talk in the caller's brand and refuses another brand's id", async () => {
    tx.speakingPresentation.findFirst.mockResolvedValue(null);
    tx.speakingPresentation.create.mockResolvedValue({ id: "p2" });
    expect(await savePresentation(context, null, talk)).toBe("p2");
    expect(tx.speakingPresentation.create.mock.calls[0][0].data).toMatchObject({ brandId: "brand-a", title: "Ready to Sell?" });
    await expect(savePresentation(context, "p-of-b", talk)).rejects.toThrow(/not found/);
    expect(tx.speakingPresentation.findFirst.mock.calls[1][0].where).toEqual({ id: "p-of-b", brandId: "brand-a" });
  });
});

describe("nothing in Speaking sends", () => {
  it("no Speaking file imports mail, SMS or Quo code", () => {
    const root = join(__dirname, "../../..");
    const dirs = ["src/lib/speaking", "src/app/(app)/speaking", "src/app/(app)/speaking/opportunities", "src/app/(app)/speaking/opportunities/[id]", "src/app/(app)/speaking/opportunities/[id]/contacts", "src/app/(app)/speaking/opportunities/[id]/needs", "src/app/(app)/speaking/opportunities/[id]/history", "src/app/(app)/speaking/calendar", "src/app/(app)/speaking/(tabs)", "src/app/(app)/speaking/(tabs)/funnel", "src/app/(app)/speaking/(tabs)/presentations", "src/app/api/speaking", "src/app/api/speaking/feed/[token]"];
    const sources = dirs.flatMap((dir) => readdirSync(join(root, dir)).filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".test.ts")).map((name) => readFileSync(join(root, dir, name), "utf8")));
    expect(sources.length).toBeGreaterThan(10);
    for (const source of sources) {
      expect(source).not.toMatch(/from "@\/lib\/(email|emailConnections|quo|phone|notifications)/);
      expect(source).not.toMatch(/nodemailer|sendMail|sendEmail|sendSms/i);
    }
  });
});
