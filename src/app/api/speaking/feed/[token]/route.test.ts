import { beforeEach, describe, expect, it, vi } from "vitest";
import { signFeedToken } from "@/lib/speaking/ics";

const mocks = vi.hoisted(() => ({ brand: vi.fn(), user: vi.fn(), membership: vi.fn(), settings: vi.fn(), rows: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { brand: { findUnique: mocks.brand }, user: { findUnique: mocks.user }, brandMembership: { findFirst: mocks.membership } } }));
vi.mock("@/lib/simpleRateLimit", () => ({ checkRateLimit: () => ({ allowed: true, remaining: 1 }) }));
vi.mock("@/lib/tenancy/context", () => ({
  createBrandDataContext: (input: unknown) => input,
  withBrandDataTransaction: mocks.transaction,
}));
import { GET } from "./route";

const secret = "feed-test-secret";
const fetchFeed = (token: string) => GET(new Request(`https://app.example.com/api/speaking/feed/${token}.ics`), { params: Promise.resolve({ token: `${token}.ics` }) });

beforeEach(() => {
  vi.resetAllMocks();
  process.env.AUTH_SECRET = secret;
  mocks.brand.mockResolvedValue({ id: "brand-a", name: "Bookkeeping Conroe", status: "ACTIVE" });
  mocks.user.mockResolvedValue({ status: "ACTIVE", platformRole: "NONE" });
  mocks.membership.mockResolvedValue({ role: "OWNER", status: "ACTIVE" });
  mocks.settings.mockResolvedValue({ feedVersion: 2, feedUserId: "tom" });
  mocks.rows.mockResolvedValue([{ id: "t1", organization: "Rotary", status: "booked", nextFollowUp: null, eventDate: new Date(Date.now() + 86_400_000), eventMinutes: null, venue: null, virtualLink: null, talkTitle: null, contactName: null }]);
  mocks.transaction.mockImplementation(async (context, operation) => {
    expect(context).toEqual({ brandId: "brand-a", actorUserId: "tom" });
    return operation({ speakingSettings: { findUnique: mocks.settings }, speakingOpportunity: { findMany: mocks.rows } });
  });
});

describe("/api/speaking/feed/<token>.ics", () => {
  it("serves the calendar for a current link", async () => {
    const response = await fetchFeed(signFeedToken("brand-a", "tom", 2, secret));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/calendar");
    const body = await response.text();
    expect(body).toContain("SUMMARY:Speaking: Rotary");
    expect(body).toContain("URL:https://app.example.com/speaking/opportunities/t1");
  });

  it("404s a forged, old or orphaned link", async () => {
    expect((await fetchFeed(signFeedToken("brand-a", "tom", 2, "wrong"))).status).toBe(404);
    expect((await fetchFeed(signFeedToken("brand-a", "tom", 1, secret))).status).toBe(404); // replaced by a new link
    mocks.membership.mockResolvedValue({ role: "OWNER", status: "SUSPENDED" });
    expect((await fetchFeed(signFeedToken("brand-a", "tom", 2, secret))).status).toBe(404);
    mocks.membership.mockResolvedValue({ role: "VIEWER", status: "ACTIVE" });
    expect((await fetchFeed(signFeedToken("brand-a", "tom", 2, secret))).status).toBe(404);
  });
});
