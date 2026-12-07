import { describe, expect, it } from "vitest";
import { parseSort, sortRows } from "./sorts";

const rows = [
  { title: "Bravo", at: "2026-12-01T00:00:00Z", views: 50, score: 40, order: 0 },
  { title: "alpha", at: "2026-12-03T00:00:00Z", views: null, score: 80, order: 1 },
  { title: "Charlie", at: null, views: 900, score: null, order: 2 },
];
const titles = (sort: Parameters<typeof sortRows>[1]) => sortRows(rows, sort).map((row) => row.title);

describe("sortRows", () => {
  it("sorts by date, views, score and title, missing values last", () => {
    expect(titles("newest")).toEqual(["alpha", "Bravo", "Charlie"]);
    expect(titles("oldest")).toEqual(["Bravo", "alpha", "Charlie"]);
    expect(titles("most-views")).toEqual(["Charlie", "Bravo", "alpha"]);
    expect(titles("fewest-views")).toEqual(["Bravo", "Charlie", "alpha"]);
    expect(titles("best-score")).toEqual(["alpha", "Bravo", "Charlie"]);
    expect(titles("worst-score")).toEqual(["Bravo", "alpha", "Charlie"]);
    expect(titles("title")).toEqual(["alpha", "Bravo", "Charlie"]);
  });

  it("falls back to newest for an unknown sort", () => {
    expect(parseSort("nope")).toBe("newest");
    expect(parseSort(["most-views"])).toBe("newest");
    expect(parseSort("title")).toBe("title");
  });
});
