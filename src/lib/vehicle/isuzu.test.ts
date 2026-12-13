import { describe, expect, it } from "vitest";
import { byUrgency, intervalLabel, ISUZU_SEED, nextDue } from "./isuzu";

const today = new Date("2026-12-12T12:00:00Z");
const item = (over: Partial<Parameters<typeof nextDue>[0]> = {}) => ({ intervalMonths: null, intervalMiles: null, lastDoneAt: null, lastDoneMiles: null, ...over });

describe("nextDue", () => {
  it("no interval and never done", () => {
    expect(nextDue(item(), 158000, today).state).toBe("no-interval");
    expect(nextDue(item({ intervalMiles: 5000 }), 158000, today).state).toBe("unknown");
  });
  it("by miles: ok, soon, overdue", () => {
    expect(nextDue(item({ intervalMiles: 5000, lastDoneMiles: 156000 }), 158000, today)).toMatchObject({ state: "ok", miles: 161000 });
    expect(nextDue(item({ intervalMiles: 5000, lastDoneMiles: 153400 }), 158000, today).state).toBe("soon");
    expect(nextDue(item({ intervalMiles: 5000, lastDoneMiles: 150000 }), 158000, today).state).toBe("overdue");
  });
  it("by date, month-end safe; whichever comes first wins", () => {
    const due = nextDue(item({ intervalMonths: 6, lastDoneAt: new Date("2026-08-31T00:00:00Z") }), null, today);
    expect(due.date?.toISOString().slice(0, 10)).toBe("2027-02-28");
    expect(due.state).toBe("ok");
    expect(nextDue(item({ intervalMonths: 6, intervalMiles: 5000, lastDoneAt: new Date("2026-11-01T00:00:00Z"), lastDoneMiles: 152000 }), 158000, today).state).toBe("overdue");
    expect(nextDue(item({ intervalMonths: 12, lastDoneAt: new Date("2025-12-20T00:00:00Z") }), null, today).state).toBe("soon");
  });
  it("sorts overdue first", () => {
    const rows = [
      { position: 0, due: nextDue(item({ intervalMiles: 5000, lastDoneMiles: 156000 }), 158000, today) },
      { position: 1, due: nextDue(item({ intervalMiles: 5000, lastDoneMiles: 150000 }), 158000, today) },
      { position: 2, due: nextDue(item(), 158000, today) },
    ];
    expect(byUrgency(rows).map((r) => r.position)).toEqual([1, 0, 2]);
  });
});

describe("seed", () => {
  it("has Tom's repair and upgrade rows in order, unique slugs", () => {
    expect(ISUZU_SEED.filter((s) => s.kind === "repair").map((s) => s.slug)).toEqual(["trans", "brakes", "tires", "lights", "seatbelt"]);
    expect(ISUZU_SEED.filter((s) => s.kind === "upgrade").map((s) => s.slug)).toEqual(["wrap", "aircon", "privacy", "storage"]);
    const keys = ISUZU_SEED.map((s) => `${s.kind}/${s.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("labels intervals", () => {
    expect(intervalLabel({ intervalMonths: 6, intervalMiles: 5000 })).toBe("Every 5,000 mi or 6 months");
    expect(intervalLabel({ intervalMonths: 24, intervalMiles: null })).toBe("Every 2 years");
    expect(intervalLabel({ intervalMonths: null, intervalMiles: null })).toBe("Not set");
  });
});
