import { describe, expect, it } from "vitest";
import { changeLists, parseLists, parseTypedSongs, type OccasionList } from "./occasionLists";

let n = 0;
const id = () => `x${++n}`;

describe("occasion set lists", () => {
  it("creates a named list once, whatever the case", () => {
    const first = changeLists([], { op: "createList", name: " Blues night " }, () => "b");
    expect(first).toEqual({ lists: [{ id: "b", name: "Blues night", songs: [] }], listId: "b" });
    const again = changeLists(first.lists, { op: "createList", name: "blues NIGHT" }, () => "c");
    expect(again).toEqual({ lists: first.lists, listId: "b" });
  });

  it("adds, edits, moves and removes songs in play order", () => {
    let { lists } = changeLists([], { op: "createList", name: "Christmas" }, () => "c");
    ({ lists } = changeLists(lists, { op: "addSongs", listId: "c", songs: [
      { title: "Run Rudolph Run", artist: "Chuck Berry" },
      { title: "Blue Christmas", artist: "Elvis Presley" },
      { title: "run rudolph run", artist: "chuck berry" },
    ] }, id));
    expect(lists[0].songs.map((s) => s.title)).toEqual(["Run Rudolph Run", "Blue Christmas"]);
    const [rudolph, blue] = lists[0].songs;
    ({ lists } = changeLists(lists, { op: "moveSong", listId: "c", id: blue.id, by: -1 }));
    expect(lists[0].songs.map((s) => s.id)).toEqual([blue.id, rudolph.id]);
    // Moving past the top changes nothing.
    expect(changeLists(lists, { op: "moveSong", listId: "c", id: blue.id, by: -1 }).lists).toBe(lists);
    ({ lists } = changeLists(lists, { op: "updateSong", listId: "c", id: blue.id, song: { note: "Key of E" } }));
    expect(lists[0].songs[0]).toMatchObject({ title: "Blue Christmas", note: "Key of E" });
    ({ lists } = changeLists(lists, { op: "removeSong", listId: "c", id: rudolph.id }));
    expect(lists[0].songs).toHaveLength(1);
  });

  it("renames and removes a list, refusing a duplicate name", () => {
    const lists: OccasionList[] = [{ id: "a", name: "Top 40", songs: [] }, { id: "b", name: "Open mic jam", songs: [] }];
    expect(() => changeLists(lists, { op: "renameList", listId: "a", name: "open mic jam" })).toThrow("Another list");
    expect(changeLists(lists, { op: "renameList", listId: "a", name: "Top 40 (2026)" }).lists[0].name).toBe("Top 40 (2026)");
    expect(changeLists(lists, { op: "removeList", listId: "a" })).toEqual({ lists: [lists[1]], listId: null });
    expect(() => changeLists(lists, { op: "removeList", listId: "gone" })).toThrow("That list is gone");
  });

  it("drops stored lists and songs that do not parse", () => {
    const lists = parseLists([
      { id: "a", name: "Blues night", songs: [{ id: "s", title: "Pride and Joy" }, { title: "no id" }] },
      { id: "b", name: "" },
      "junk",
    ]);
    expect(lists).toEqual([{ id: "a", name: "Blues night", songs: [{ id: "s", title: "Pride and Joy", artist: "", note: "" }] }]);
    expect(parseLists(null)).toEqual([]);
  });

  it("reads typed and pasted lines, bare titles included", () => {
    const text = `Mustang Sally
2. "Pride and Joy" – Stevie Ray Vaughan
- Born Under a Bad Sign - Albert King
Here are some more blues songs you could try for the night:

The Thrill Is Gone`;
    expect(parseTypedSongs(text)).toEqual([
      { title: "Mustang Sally", artist: "", note: "" },
      { title: "Pride and Joy", artist: "Stevie Ray Vaughan", note: "" },
      { title: "Born Under a Bad Sign", artist: "Albert King", note: "" },
      { title: "The Thrill Is Gone", artist: "", note: "" },
    ]);
  });
});
