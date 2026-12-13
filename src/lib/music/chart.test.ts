import { describe, expect, it } from "vitest";
import { BACKING_CATALOG } from "./catalog";
import { barAt, barLabel, nashville, parseChart, timeline, tonicOf } from "./chart";

describe("Nashville numbers", () => {
  it("counts a minor key from its relative major, like the backing videos", () => {
    const tonic = tonicOf("F#m")!;
    expect(tonic.name).toBe("A");
    expect(["F#m", "A", "E", "D", "B"].map((c) => nashville(c, tonic.pc))).toEqual(["6m", "1", "5", "4", "2"]);
  });

  it("uses the numbers key when set (minor blues from the minor root)", () => {
    const tonic = tonicOf("Gm", "G")!;
    expect(["Gm7", "C7", "Cm7", "Bb", "F/G"].map((c) => nashville(c, tonic.pc))).toEqual(["1m⁷", "4⁷", "4m⁷", "b3", "b7/1"]);
  });

  it("keeps no-chord and unknown chords as written", () => {
    expect(nashville("N.C.", 0)).toBe("N.C.");
    expect(nashville("Xyz", 0)).toBe("Xyz");
    expect(tonicOf("")).toBeNull();
  });
});

describe("charts and timing", () => {
  const chart = parseChart("Intro: F#m | A E\nVerse 1: D | D | B | B | F#m\n\nEnd: F#m");

  it("reads sections, half-bar chords and the end hit", () => {
    expect(chart.sections).toEqual([
      { name: "Intro", bars: [["F#m", "F#m"], ["A", "E"]] },
      { name: "Verse 1", bars: [["D", "D"], ["D", "D"], ["B", "B"], ["B", "B"], ["F#m", "F#m"]] },
    ]);
    expect(chart.end).toBe("F#m");
    expect(parseChart("Verse: G | Hm7 | Q").problems).toEqual(["Hm7", "Q"]);
  });

  it("times bars after a one-bar count-in and lays out lines of four", () => {
    const { bars, lines } = timeline(chart, 120);
    expect(bars.map((b) => b.at)).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
    expect(lines.map((l) => [l.section, l.bars])).toEqual([["Intro", [0, 1]], ["Verse 1", [2, 3, 4, 5]], ["Verse 1", [6]], ["End", [7]]]);
    expect(lines[2].firstOfSection).toBe(false);
    expect(barAt(bars, 1.9)).toBe(-1);
    expect(barAt(bars, 4.5)).toBe(1);
    expect(barLabel(bars[1].chords, tonicOf("F#m")!.pc)).toBe("1  5");
  });

  it("starts bar 1 where the backing video says when set", () => {
    expect(timeline(chart, 120, 1, 7.5).bars[0].at).toBe(7.5);
  });

  it("parses every catalog chart cleanly at the videos' bar times", () => {
    for (const song of BACKING_CATALOG) {
      const parsed = parseChart(song.chart);
      expect(parsed.problems, song.title).toEqual([]);
      expect(parsed.end, song.title).toBeTruthy();
      expect(tonicOf(song.key, song.numbersKey), song.title).not.toBeNull();
    }
    const tush = BACKING_CATALOG.find((s) => s.title === "Tush")!;
    const { bars } = timeline(parseChart(tush.chart), tush.tempo);
    expect(bars).toHaveLength(79);
    expect(bars[0].at).toBeCloseTo(1.644, 2);
  });
});
