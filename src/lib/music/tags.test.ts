import { describe, expect, it } from "vitest";
import { shapeTags } from "./tagger";
import { decade, suggestVenues, tagChips, tagFieldsSchema } from "./tags";

describe("suggestVenues", () => {
  it("Gin Blossoms (upbeat, clean) fits a family beer garden and a bar, not a quiet room", () => {
    expect(suggestVenues("upbeat", "clean")).toEqual(["family", "bar", "dive"]);
  });

  it("a clean ballad fits everywhere", () => {
    expect(suggestVenues("quiet", "clean")).toEqual(["quiet", "family", "bar", "dive"]);
  });

  it("Limp Bizkit or Pantera (heavy or explicit) is dive bar only", () => {
    expect(suggestVenues("heavy", "explicit")).toEqual(["dive"]);
    expect(suggestVenues("heavy", "clean")).toEqual(["dive"]);
    expect(suggestVenues("upbeat", "explicit")).toEqual(["dive"]);
  });

  it("some language keeps a song out of family and quiet rooms but fine for a bar", () => {
    expect(suggestVenues("easy", "mild")).toEqual(["bar", "dive"]);
  });

  it("no suggestion until both energy and lyrics are known", () => {
    expect(suggestVenues("", "clean")).toEqual([]);
    expect(suggestVenues("upbeat", "")).toEqual([]);
  });
});

describe("tagFieldsSchema", () => {
  it("keeps venues in the fixed order without repeats, and empty year as null", () => {
    expect(tagFieldsSchema.parse({ year: null, venues: ["dive", "family", "dive"] })).toEqual({
      year: null, album: "", genre: "", energy: "", lyricRating: "", vocals: "", venues: ["family", "dive"],
    });
  });

  it("refuses an unknown venue or energy and a silly year", () => {
    expect(() => tagFieldsSchema.parse({ venues: ["church"] })).toThrow();
    expect(() => tagFieldsSchema.parse({ energy: "loud" })).toThrow();
    expect(() => tagFieldsSchema.parse({ year: "199" })).toThrow();
  });
});

describe("chips and decades", () => {
  it("shows year, artist, album, genre, energy and lyrics in order, skipping blanks", () => {
    expect(tagChips({ year: 1992, artist: "Gin Blossoms", album: "New Miserable Experience", genre: "Alternative", energy: "upbeat", lyricRating: "clean" }))
      .toEqual(["1992", "Gin Blossoms", "New Miserable Experience", "Alternative", "Upbeat", "Clean"]);
    expect(tagChips({ year: null, artist: "", album: "", genre: "Metal", energy: "", lyricRating: "explicit" })).toEqual(["Metal", "Explicit"]);
  });

  it("decade", () => {
    expect(decade(1994)).toBe("1990s");
    expect(decade(null)).toBe("");
  });
});

describe("shapeTags", () => {
  it("matches answers by number, drops unknown values, suggests venues, skips songs with no answer", () => {
    const out = shapeTags([{ id: "hey-jealousy" }, { id: "walk" }, { id: "missing" }], [
      { n: 2, year: 1992, album: "Vulgar Display of Power", genre: "Metal", energy: "heavy", lyricRating: "explicit" },
      { n: 1, year: 1992, album: " New Miserable Experience ", genre: "Alternative", energy: "upbeat", lyricRating: "clean" },
      { n: 9, year: 2000, album: "x", genre: "x", energy: "upbeat", lyricRating: "clean" },
    ]);
    expect(out).toEqual([
      { id: "hey-jealousy", year: 1992, album: "New Miserable Experience", genre: "Alternative", energy: "upbeat", lyricRating: "clean", venues: ["family", "bar", "dive"] },
      { id: "walk", year: 1992, album: "Vulgar Display of Power", genre: "Metal", energy: "heavy", lyricRating: "explicit", venues: ["dive"] },
    ]);
  });

  it("an out-of-range year or unknown energy is left blank", () => {
    const [t] = shapeTags([{ id: "a" }], [{ n: 1, year: 12, album: "", genre: "Rock", energy: "loud", lyricRating: "clean" }]);
    expect(t).toMatchObject({ year: null, energy: "", venues: [] });
  });
});
