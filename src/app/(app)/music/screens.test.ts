import type { Prisma } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BACKING_CATALOG } from "@/lib/music/catalog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({}));

const { ListClient } = await import("./lists/[listId]/ListClient");
const { SongClient } = await import("./songs/[songId]/SongClient");
const { StageClient } = await import("./stage/StageClient");
const { ListsClient } = await import("./lists/ListsClient");

const refugee = BACKING_CATALOG[0];
const song = (id: string, over: Partial<typeof base> = {}) => ({ ...base, id, ...over });
const base = {
  id: "", title: refugee.title, artist: refugee.artist, key: refugee.key, numbersKey: "", tempo: refugee.tempo as number | null, feel: "straight",
  chart: refugee.chart, countIn: 1, firstBarAt: null as number | null, backingUrl: refugee.backingUrl, originalUrl: "", notes: "",
  lyrics: "", chartDraft: false, backingStatus: "", backingNote: "", writers: "", firstRecorded: "", history: "",
  versions: [] as Prisma.JsonValue, infoSources: [] as Prisma.JsonValue, infoAt: null as Date | null,
  year: null as number | null, album: "", genre: "", energy: "", lyricRating: "", venues: [] as string[], tagsDraft: false, vocals: "",
};
const html = (el: unknown) => renderToStaticMarkup(el as never);

describe("music screens", () => {
  it("lists page: numbered lists with Go, and the occasions not made yet", () => {
    const out = html(createElement(ListsClient, { lists: [{ id: "b", name: "Blues night", titles: ["Refugee"] }] }));
    expect(out).toMatch(/1\.<\/span>[^]*Blues night[^]*1 song · Refugee/);
    expect(out).toContain('href="/music/stage?list=b"');
    expect(out).not.toContain(">Blues night</button>");
    expect(out).toContain(">Top 40</button>");
  });

  it("list page: songs in order with key, BPM and what they have, a Go button and the add tabs", () => {
    const out = html(createElement(ListClient, { list: { id: "b", name: "Blues night", songs: [song("1"), song("2", { title: "Mustang Sally", artist: "", key: "", tempo: null, chart: "", backingUrl: "" })] }, library: [] }));
    expect(out).toContain("Go ▶");
    expect(out).toMatch(/1\.<\/span>[^]*Refugee[^]*F#m · 120 BPM · chart · backing track[^]*2\.<\/span>[^]*Mustang Sally/);
    for (const tab of ["Type or paste", "Spreadsheet", "From your songs"]) expect(out).toContain(tab);
  });

  it("list page: Move or copy on each song only when there is another list to send it to", () => {
    const songs = [song("1"), song("2", { title: "Mustang Sally" })];
    const alone = html(createElement(ListClient, { list: { id: "b", name: "Blues night", songs }, library: [] }));
    expect(alone).not.toContain("Move or copy");
    const out = html(createElement(ListClient, { list: { id: "b", name: "Blues night", songs }, library: [], otherLists: [{ id: "w", name: "Wedding" }] }));
    expect(out.match(/>Move or copy<\/button>/g)).toHaveLength(2);
    expect(out).not.toContain("Send “"); // the picker opens only when asked
  });

  it("song page: info, versions, chord shapes, chart with lyrics, backing request", () => {
    const out = html(createElement(SongClient, { song: song("1", {
      chartDraft: true, lyrics: "Intro:\nhum along", writers: "Tom Petty, Mike Campbell", firstRecorded: "Tom Petty and the Heartbreakers, 1979", history: "From Damn the Torpedoes.",
      infoAt: new Date(), versions: [{ artist: "Tom Petty and the Heartbreakers", year: 1979, note: "The original" }, { artist: "Somebody Else", year: 2001, note: "Slower" }],
      infoSources: [{ title: "Wikipedia", url: "https://en.wikipedia.org/wiki/Refugee_(Tom_Petty_song)" }],
    }), lists: [{ id: "b", name: "Blues night" }], backTo: "b" }));
    expect(out).toContain("First recorded by</span> Tom Petty and the Heartbreakers, 1979");
    expect(out).toMatch(/Tom Petty and the Heartbreakers<\/span>[^]*You play this one[^]*Somebody Else[^]*Use this version/);
    expect(out).toContain("This chart is an AI draft");
    expect(out).toContain('aria-label="F#m chord shape"');
    expect(out).toContain("hum along");
    expect(out).toContain("Build a new one in Ardour");
    expect(out).toContain("Numbers in A (key F#m)");
    expect(out).toContain(">6m<");
    expect(out).toContain("youtube-nocookie.com/embed/KgFsm2F_300");
    expect(out).toContain('href="/music/stage?song=1&amp;list=b"');
    expect(out).toContain(">Fill tags</button>");
  });

  it("song page tags: chips in order, venues in green, and the AI-guess note until checked", () => {
    const tagged = { year: 1979, album: "Damn the Torpedoes", genre: "Classic rock", energy: "upbeat", lyricRating: "clean", venues: ["family", "bar", "dive"] };
    const out = html(createElement(SongClient, { song: song("1", { ...tagged, tagsDraft: true }), lists: [], backTo: null }));
    expect(out).toMatch(/>1979<[^]*>Tom Petty and the Heartbreakers<[^]*>Damn the Torpedoes<[^]*>Classic rock<[^]*>Upbeat<[^]*>Clean<[^]*>Family friendly<[^]*>Bar<[^]*>Dive bar</);
    expect(out).toContain("These tags are an AI guess");
    expect(out).toContain(">Fill again</button>");
    const checked = html(createElement(SongClient, { song: song("1", tagged), lists: [], backTo: null }));
    expect(checked).not.toContain("AI guess");
    expect(checked).not.toContain(">Fill tags</button>");
  });

  it("bulk: a tick box on every song and list; the bulk bar stays hidden until something is picked", () => {
    const list = html(createElement(ListClient, { list: { id: "b", name: "Blues night", songs: [song("1"), song("2", { title: "Tush" })] }, library: [], otherLists: [{ id: "w", name: "Wedding" }] }));
    expect(list.match(/type="checkbox"[^>]*aria-label="Pick /g)).toHaveLength(2);
    expect(list).not.toContain("Bulk actions");
    const lists = html(createElement(ListsClient, { lists: [{ id: "b", name: "Blues night", titles: [] }, { id: "w", name: "Wedding", titles: [] }] }));
    expect(lists).toContain('aria-label="Pick Wedding"');
  });

  it("song page: a Rename button, and the vocals tag shows as a chip", () => {
    const out = html(createElement(SongClient, { song: song("1", { vocals: "guitar", genre: "Rock" }), lists: [], backTo: null }));
    expect(out).toContain(">Rename</button>");
    expect(out).toContain(">Guitar only<");
  });

  it("list page: tag chips on each song and a venue check", () => {
    const out = html(createElement(ListClient, { list: { id: "b", name: "Blues night", songs: [song("1", { year: 1979, genre: "Classic rock", venues: ["family"] })] }, library: [] }));
    expect(out).toMatch(/Refugee[^]*>1979<[^]*>Classic rock<[^]*>Family friendly</);
    expect(out).toContain("Check for a venue:");
  });

  it("stage: title, count-in, the first lines in numbers, and Go", () => {
    const out = html(createElement(StageClient, { listId: "b", name: "Blues night", songs: [song("1"), song("2", { title: "Tush" })], start: 0 }));
    expect(out).toContain("Blues night · 1 of 2");
    expect(out).toContain("Numbers in A");
    expect(out).toContain("Count-in");
    expect(out).toMatch(/Intro[^]*6m[^]*1  5/);
    expect(out).toContain("▶ Go");
  });
});
