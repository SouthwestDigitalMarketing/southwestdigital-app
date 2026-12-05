import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyScanFinding, decideScan, parseScanIngest, type StoredFinding } from "./ingest";
import { SCAN_ROLES, SCAN_ROOMS } from "./vocab";

const openBody = {
  brand: "bookkeeping-conroe",
  room: "inbox",
  key: "unanswered:858",
  what: "Kevin has not been answered for 2 days",
  severity: "urgent",
  evidence: "Zoho INBOX UID 858",
  fixLevel: 2,
  role: "mail-desk",
  presence: "open",
};

function row(over: Partial<StoredFinding> = {}): StoredFinding {
  return {
    id: "f1",
    state: "open",
    what: openBody.what,
    severity: "urgent",
    evidence: openBody.evidence,
    fixLevel: 2,
    roleKey: "mail-desk",
    doneNote: null,
    firstSeenAt: new Date("2026-11-12T12:00:00Z"),
    lastSeenAt: new Date("2026-11-12T12:00:00Z"),
    closedAt: null,
    ...over,
  };
}

describe("parseScanIngest", () => {
  it("accepts a Bookkeeping Conroe finding", () => {
    const parsed = parseScanIngest(openBody);
    expect(parsed.ok).toBe(true);
  });
  it("refuses another brand, an unknown field, and a done note on an open finding", () => {
    expect(parseScanIngest({ ...openBody, brand: "melbourne-cfo" })).toMatchObject({ ok: false, status: 403 });
    expect(parseScanIngest({ ...openBody, send: true })).toMatchObject({ ok: false, status: 400 });
    expect(parseScanIngest({ ...openBody, doneNote: "sent the reply" })).toMatchObject({ ok: false, status: 400 });
  });
});

describe("decideScan", () => {
  const parsed = parseScanIngest(openBody);
  if (!parsed.ok) throw new Error("fixture");
  const input = parsed.value;

  it("inserts a new open finding and updates a repeat without reopening", () => {
    expect(decideScan(null, input)).toEqual({ action: "insert" });
    expect(decideScan(row(), input)).toEqual({ action: "update", reopened: false, changed: false });
    expect(decideScan(row({ what: "older" }), input)).toEqual({ action: "update", reopened: false, changed: true });
  });
  it("closes an open finding, skips a problem that was never seen, and reopens a return", () => {
    const gone = { ...input, presence: "gone" as const, doneNote: "He replied." };
    expect(decideScan(row(), gone)).toEqual({ action: "close", doneNote: "He replied." });
    expect(decideScan(null, gone)).toEqual({ action: "skip" });
    expect(decideScan(row({ state: "closed" }), input)).toEqual({ action: "update", reopened: true, changed: true });
  });
});

describe("applyScanFinding", () => {
  it("stores a new finding and does not call anything else", async () => {
    const parsed = parseScanIngest(openBody);
    if (!parsed.ok) throw new Error("fixture");
    const created: unknown[] = [];
    const tx = {
      scanRole: { findUnique: async () => ({ id: "role-1" }) },
      scanFinding: {
        findUnique: async () => null,
        create: async (args: { data: Record<string, unknown> }) => {
          created.push(args.data);
          return row({ id: "new" });
        },
        update: async () => { throw new Error("no update"); },
      },
    };
    const result = await applyScanFinding(tx, "brand-1", parsed.value, new Date("2026-11-12T18:00:00Z"));
    expect(result).toMatchObject({ mode: "log-only", id: "new", state: "open", created: true });
    expect(created).toEqual([expect.objectContaining({ brandId: "brand-1", state: "open", roleId: "role-1" })]);
  });
});

describe("the schema SQL", () => {
  // Scanner tables live in the 2026-11-18 baseline migration; later rooms are
  // added by their own migrations (20261123070000_scan_pipeline_room).
  const sql =
    readFileSync("prisma/migrations/0_init/migration.sql", "utf8") +
    readFileSync("prisma/migrations/20261123070000_scan_pipeline_room/migration.sql", "utf8");
  it("forces brand row-level security and checks every room and role", () => {
    expect(sql).toContain('ALTER TABLE "ScanFinding" FORCE ROW LEVEL SECURITY');
    expect(sql).toContain('ALTER TABLE "ScanRole" FORCE ROW LEVEL SECURITY');
    expect(sql).toContain("CREATE POLICY scan_finding_brand_context");
    expect(sql).toContain("CREATE POLICY scan_role_brand_context");
    for (const room of SCAN_ROOMS) expect(sql).toContain(`'${room.key}'::text`);
    for (const role of SCAN_ROLES) expect(sql).toContain(`'${role.key}'::text`);
  });
});
