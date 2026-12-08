import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headersGet: vi.fn(),
  found: vi.fn(),
  capabilities: vi.fn(),
  quoteFindFirst: vi.fn(),
  revisionFindFirst: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: mocks.headersGet }),
}));
vi.mock("@/lib/engagements/publicProposalAccess", () => ({
  findPublishedPublicQuote: (...args: unknown[]) => mocks.found(...args),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    quote: { findFirst: mocks.quoteFindFirst },
    quoteRevision: { findFirst: mocks.revisionFindFirst },
  },
}));
vi.mock("@/lib/database/schemaCapabilities", () => ({
  getSchemaCapabilities: (...args: unknown[]) => mocks.capabilities(...args),
}));

import { GET } from "./route";

const PUBLISHED_AT = new Date("2026-01-15T00:00:00.000Z");

function call() {
  return GET(new Request("https://firm.example.test/api/proposal/tok/version"), {
    params: Promise.resolve({ engagementId: "tok" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headersGet.mockImplementation((name: string) =>
    name === "x-hostname" ? "firm.example.test" : null,
  );
  mocks.found.mockResolvedValue({ brand: { id: "brand" }, quote: { id: "quote" } });
  mocks.capabilities.mockResolvedValue({ quoteRevisions: true });
  mocks.revisionFindFirst.mockResolvedValue({ version: 3 });
  mocks.quoteFindFirst.mockResolvedValue({ publishedAt: PUBLISHED_AT });
});

describe("proposal version route", () => {
  it("returns only publishedAt and version with no-store", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["publishedAt", "version"]);
    expect(body).toEqual({ publishedAt: PUBLISHED_AT.toISOString(), version: 3 });
  });

  it("falls back to version 1 when no revision exists", async () => {
    mocks.revisionFindFirst.mockResolvedValue(null);
    const body = (await (await call()).json()) as Record<string, unknown>;
    expect(body.version).toBe(1);
  });

  it("skips the revision lookup when the capability is off", async () => {
    mocks.capabilities.mockResolvedValue({ quoteRevisions: false });
    const body = (await (await call()).json()) as Record<string, unknown>;
    expect(body.version).toBe(1);
    expect(mocks.revisionFindFirst).not.toHaveBeenCalled();
  });

  it("404s for an unknown token like the public page", async () => {
    mocks.found.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(404);
    expect(mocks.quoteFindFirst).not.toHaveBeenCalled();
  });

  it("404s for a foreign-brand token like the public page", async () => {
    mocks.found.mockImplementation(async ({ token }: { token: string }) =>
      token === "tok" ? null : { brand: { id: "other" }, quote: { id: "other-quote" } },
    );
    expect((await call()).status).toBe(404);
  });

  it("404s when the token is no longer published and never writes", async () => {
    mocks.quoteFindFirst.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });
});
