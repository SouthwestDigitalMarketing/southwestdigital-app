import { describe, expect, it } from "vitest";
import { lineLyrics, parseChart, parseLyrics, timeline, chordsIn } from "./chart";
import { chordShape } from "./shapes";

describe("chord shapes", () => {
  it("uses the open shape when there is one", () => {
    expect(chordShape("G")).toEqual({ frets: [3, 2, 0, 0, 0, 3], baseFret: 1, barre: null });
    expect(chordShape("D/F#")?.frets).toEqual([-1, -1, 0, 2, 3, 2]);
  });

  it("moves a barre shape for the rest, lowest on the neck", () => {
    expect(chordShape("F#m")).toEqual({ frets: [2, 4, 4, 2, 2, 2], baseFret: 2, barre: 2 });
    expect(chordShape("Bb")).toEqual({ frets: [-1, 1, 3, 3, 3, 1], baseFret: 1, barre: 1 });
    expect(chordShape("Gm7")?.frets).toEqual([3, 5, 3, 3, 3, 3]);
    expect(chordShape("Hm")).toBeNull();
  });
});

describe("lyrics with the chart", () => {
  it("puts each lyric line under its chart line, repeating a chorus", () => {
    const chart = parseChart("Verse 1: G | G | C | C | G | G | D | D\nChorus: C | G\nChorus: C | G");
    const { lines } = timeline(chart, 120);
    const lyrics = parseLyrics("Verse 1:\nfirst line\nsecond line\n\n[Chorus]\nla la");
    expect(lineLyrics(lines, lyrics)).toEqual(["first line", "second line", "la la"]);
    expect(chordsIn(chart)).toEqual(["G", "C", "D"]);
  });
});
