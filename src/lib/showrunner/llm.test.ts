import { afterEach, describe, expect, it, vi } from "vitest";
import { askJson } from "./llm";

const ask = { instructions: "i", input: "x", schema: { type: "object" }, name: "t", maxTokens: 100 };
const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });

describe("askJson Gemini fallback", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses Flash-Lite when Flash is overloaded", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubEnv("SHOWRUNNER_GEMINI_MODEL", "");
    const urls: string[] = [];
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      urls.push(String(url));
      return urls.length === 1 ? new Response("busy", { status: 503 }) : ok('{"a":1}');
    }) as unknown as typeof fetch;
    const answer = await askJson(ask, fetcher);
    expect(answer).toEqual({ raw: '{"a":1}', model: "gemini-flash-lite-latest" });
    expect(urls[0]).toContain("gemini-flash-latest:");
    expect(urls[1]).toContain("gemini-flash-lite-latest:");
  });

  it("says plainly when both fail", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "k");
    const fetcher = vi.fn(async () => new Response("busy", { status: 503 })) as unknown as typeof fetch;
    await expect(askJson(ask, fetcher)).rejects.toThrow("Johnny could not be reached (Gemini 503). Try again.");
  });
});
