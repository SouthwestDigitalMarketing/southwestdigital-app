import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { parseSopPayload } = await import("./sops");

const good = { path: "sops/sop-monthly-close.md", title: "SOP — monthly close", body: "# x", sha: "abc" };

describe("parseSopPayload", () => {
  it("accepts vault SOP paths", () => {
    expect(parseSopPayload({ sops: [good], complete: true })).toEqual({
      sops: [{ ...good, summary: null }],
      complete: true,
    });
  });

  it("refuses paths outside sops/ and missing fields", () => {
    expect(() => parseSopPayload({ sops: [{ ...good, path: "../secrets.md" }] })).toThrow(/path/);
    expect(() => parseSopPayload({ sops: [{ ...good, path: "clients/acme.md" }] })).toThrow(/path/);
    expect(() => parseSopPayload({ sops: [{ ...good, title: "" }] })).toThrow(/title/);
    expect(() => parseSopPayload({ sops: [{ ...good, sha: "" }] })).toThrow(/sha/);
    expect(() => parseSopPayload({})).toThrow(/array/);
  });

  it("only a complete sync removes SOPs", () => {
    expect(parseSopPayload({ sops: [good] }).complete).toBe(false);
  });
});
