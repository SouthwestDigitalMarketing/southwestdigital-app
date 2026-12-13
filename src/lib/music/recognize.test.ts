import { describe, expect, it, vi } from "vitest";
import { readAudD, recognize } from "./recognize";

describe("AudD answers", () => {
  it("reads title, artist, genres and year", () => {
    expect(readAudD({ status: "success", result: { title: "Pride and Joy", artist: "Stevie Ray Vaughan", release_date: "1983-06-13", apple_music: { genreNames: ["Blues", "Music"] } } }))
      .toEqual({ heard: { title: "Pride and Joy", artist: "Stevie Ray Vaughan", genres: ["Blues", "Music"], year: 1983 } });
  });

  it("says nothing was heard, or passes on AudD's error", () => {
    expect(readAudD({ status: "success", result: null })).toEqual({ heard: null });
    expect(readAudD({ status: "error", error: { error_message: "Recognition limit reached" } })).toEqual({ heard: null, error: "AudD: Recognition limit reached" });
  });

  it("sends the clip with the key and asks for genre details", async () => {
    process.env.AUDD_API_TOKEN = "test-token";
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "success", result: null })));
    await recognize(new Blob(["x"]), fetcher as unknown as typeof fetch);
    const form = (fetcher.mock.calls[0] as unknown as [string, { body: FormData }])[1].body;
    expect(form.get("api_token")).toBe("test-token");
    expect(form.get("return")).toBe("apple_music,spotify");
    delete process.env.AUDD_API_TOKEN;
  });
});
