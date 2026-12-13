import { describe, expect, it } from "vitest";
import { guessColumns, parseCsv, parseTypedSongs, songFieldsSchema, songKey, songsFromRows, suggestList, youtubeId } from "./songs";

describe("music songs", () => {
  it("reads typed and pasted lines, bare titles included", () => {
    const text = `Mustang Sally
2. "Pride and Joy" – Stevie Ray Vaughan
- Born Under a Bad Sign - Albert King
Here are some more blues songs you could try for the night:

The Thrill Is Gone`;
    expect(parseTypedSongs(text)).toEqual([
      { title: "Mustang Sally", artist: "" },
      { title: "Pride and Joy", artist: "Stevie Ray Vaughan" },
      { title: "Born Under a Bad Sign", artist: "Albert King" },
      { title: "The Thrill Is Gone", artist: "" },
    ]);
  });

  it("treats the same song in other case and punctuation as one", () => {
    expect(songKey({ title: "Waitin' for the Bus", artist: "ZZ Top" })).toBe(songKey({ title: "waitin for the bus ", artist: "zz top" }));
  });

  it("finds the YouTube id in every link shape", () => {
    for (const link of ["https://youtu.be/KgFsm2F_300", "https://www.youtube.com/watch?v=KgFsm2F_300&t=3", "https://m.youtube.com/watch?feature=x&v=KgFsm2F_300", "https://youtube.com/shorts/KgFsm2F_300"]) {
      expect(youtubeId(link)).toBe("KgFsm2F_300");
    }
    expect(youtubeId("https://example.com/watch?v=KgFsm2F_300")).toBeNull();
  });

  it("checks song fields", () => {
    expect(songFieldsSchema.parse({ title: " Tush ", tempo: "146" })).toMatchObject({ title: "Tush", tempo: 146, countIn: 1, firstBarAt: null });
    expect(() => songFieldsSchema.parse({ title: "Tush", tempo: 900 })).toThrow("30 to 300");
    expect(() => songFieldsSchema.parse({ title: "Tush", backingUrl: "javascript:alert(1)" })).toThrow("http");
  });
});

describe("spreadsheet upload", () => {
  it("reads CSV with quotes and finds the columns by header", () => {
    const rows = parseCsv('#,Song,Artist,BPM,Key\n1,"Kansas City","Albert King",120,C\n2,"Crossroads, live",Cream,,A\n,,,,\n');
    const { columns, hasHeader } = guessColumns(rows[0]);
    expect(columns).toEqual(["skip", "title", "artist", "tempo", "key"]);
    expect(songsFromRows(rows, columns, hasHeader)).toEqual([
      { title: "Kansas City", artist: "Albert King", key: "C", tempo: 120 },
      { title: "Crossroads, live", artist: "Cream", key: "A" },
    ]);
  });

  it("takes column 1 as the song when there is no header", () => {
    const rows = parseCsv("One Way Out\tAllman Brothers\nGoing Down\tFreddie King");
    const { columns, hasHeader } = guessColumns(rows[0]);
    expect(hasHeader).toBe(false);
    expect(songsFromRows(rows, columns, hasHeader).map((s) => s.title)).toEqual(["One Way Out", "Going Down"]);
  });
});

describe("what's playing", () => {
  const lists = [{ id: "b", name: "Blues night" }, { id: "c", name: "Christmas" }, { id: "t", name: "Top 40" }];

  it("offers the list that fits the song heard", () => {
    expect(suggestList({ title: "Pride and Joy", artist: "SRV", genres: ["Blues", "Music"], year: 1983 }, lists)).toEqual({ listId: "b", newName: null });
    expect(suggestList({ title: "Run Rudolph Run", artist: "Chuck Berry", genres: ["Rock"], year: 1958 }, lists)).toEqual({ listId: "c", newName: null });
    expect(suggestList({ title: "New one", artist: "X", genres: ["Pop"], year: new Date().getFullYear() }, lists)).toEqual({ listId: "t", newName: null });
  });

  it("suggests a new list when none fits", () => {
    expect(suggestList({ title: "Wagon Wheel", artist: "Darius Rucker", genres: ["Country"], year: 2013 }, lists)).toEqual({ listId: null, newName: "Country" });
    expect(suggestList({ title: "Clair de Lune", artist: "Debussy", genres: ["Classical"], year: 1905 }, lists)).toEqual({ listId: null, newName: "Classical night" });
  });
});
