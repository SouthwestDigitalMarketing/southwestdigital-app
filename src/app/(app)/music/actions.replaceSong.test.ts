import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory list rows and library stand in for the database; the action runs against them.
type Row = { listId: string; songId: string; position: number; brandId: string };
type Song = { id: string; title: string; artist: string };
const state = vi.hoisted(() => ({ rows: [] as Row[], lists: new Set<string>(), songs: [] as Song[] }));

const tx = {
  $queryRaw: vi.fn(async (_parts: TemplateStringsArray, listId: string) => (state.lists.has(listId) ? [{ id: listId }] : [])),
  musicSong: {
    findFirst: vi.fn(async ({ where }: { where: { id: string } }) => state.songs.find((s) => s.id === where.id) ?? null),
    findMany: vi.fn(async () => state.songs),
    create: vi.fn(async ({ data }: { data: Song }) => {
      const song = { id: `new-${state.songs.length}`, title: data.title, artist: data.artist ?? "" };
      state.songs.push(song);
      return { id: song.id };
    }),
  },
  musicListSong: {
    findMany: vi.fn(async ({ where }: { where: { listId: string } }) =>
      state.rows.filter((r) => r.listId === where.listId).sort((a, b) => a.position - b.position).map((r) => ({ songId: r.songId }))),
    createMany: vi.fn(async ({ data }: { data: Row[] }) => { state.rows.push(...data); }),
    deleteMany: vi.fn(async ({ where }: { where: { listId: string; songId: string } }) => {
      state.rows = state.rows.filter((r) => !(r.listId === where.listId && r.songId === where.songId));
    }),
    update: vi.fn(async ({ where, data }: { where: { listId_songId: { listId: string; songId: string } }; data: { position: number } }) => {
      const row = state.rows.find((r) => r.listId === where.listId_songId.listId && r.songId === where.listId_songId.songId);
      if (row) row.position = data.position;
    }),
  },
};

vi.mock("@/lib/brands/staff", () => ({ requireStaffBrandOrThrow: vi.fn(async () => ({ dataContext: { brandId: "brand-a", actorUserId: "u" } })) }));
vi.mock("@/lib/tenancy/context", () => ({ withBrandDataTransaction: (_ctx: unknown, fn: (t: typeof tx) => unknown) => fn(tx) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/music/draft", () => ({ draftChart: vi.fn() }));
vi.mock("@/lib/music/recognize", () => ({ recognize: vi.fn() }));
vi.mock("@/lib/music/songInfo", () => ({ researchSong: vi.fn() }));

const { replaceSongInListAction } = await import("./actions");

const order = (listId: string) => state.rows.filter((r) => r.listId === listId).sort((a, b) => a.position - b.position).map((r) => r.songId);
const positions = (listId: string) => state.rows.filter((r) => r.listId === listId).map((r) => r.position).sort();
const put = (listId: string, songIds: string[]) => songIds.forEach((songId, position) => state.rows.push({ listId, songId, position, brandId: "brand-a" }));

beforeEach(() => {
  state.rows = [];
  state.lists = new Set(["blues"]);
  state.songs = [
    { id: "refugee", title: "Refugee", artist: "Tom Petty" },
    { id: "tush", title: "Tush", artist: "ZZ Top" },
    { id: "la-grange", title: "La Grange", artist: "ZZ Top" },
    { id: "mustang-sally", title: "Mustang Sally", artist: "Wilson Pickett" },
  ];
  put("blues", ["refugee", "tush", "la-grange"]);
});

describe("replaceSongInListAction", () => {
  it("a library song takes the old song's spot; the old song stays in the library", async () => {
    expect(await replaceSongInListAction("blues", "tush", { songId: "mustang-sally" })).toEqual({ id: "mustang-sally", moved: false });
    expect(order("blues")).toEqual(["refugee", "mustang-sally", "la-grange"]);
    expect(positions("blues")).toEqual([0, 1, 2]);
    expect(state.songs.some((s) => s.id === "tush")).toBe(true);
  });

  it("a typed song is matched to the library by title and artist", async () => {
    expect(await replaceSongInListAction("blues", "refugee", { title: "mustang sally", artist: "wilson pickett" })).toEqual({ id: "mustang-sally", moved: false });
    expect(order("blues")).toEqual(["mustang-sally", "tush", "la-grange"]);
  });

  it("a typed song not in the library is added to it, then put in the spot", async () => {
    const result = await replaceSongInListAction("blues", "la-grange", { title: "American Girl", artist: "Tom Petty" });
    expect(result.error).toBeUndefined();
    expect(state.songs.find((s) => s.id === result.id)?.title).toBe("American Girl");
    expect(order("blues")).toEqual(["refugee", "tush", result.id]);
  });

  it("a replacement already on the list moves into the spot instead of doubling", async () => {
    expect(await replaceSongInListAction("blues", "refugee", { songId: "la-grange" })).toEqual({ id: "la-grange", moved: true });
    expect(order("blues")).toEqual(["la-grange", "tush"]);
    expect(positions("blues")).toEqual([0, 1]);
  });

  it("refuses the same song, a song not on the list, an unknown song and a list that is gone", async () => {
    expect(await replaceSongInListAction("blues", "tush", { songId: "tush" })).toEqual({ error: "Pick a different song." });
    expect(await replaceSongInListAction("blues", "mustang-sally", { songId: "tush" })).toEqual({ error: "That song is no longer on the list." });
    expect(await replaceSongInListAction("blues", "tush", { songId: "gone" })).toEqual({ error: "That song is gone. Reload the page." });
    expect(await replaceSongInListAction("gone", "tush", { songId: "refugee" })).toEqual({ error: "That list is gone. Reload the page." });
    expect(order("blues")).toEqual(["refugee", "tush", "la-grange"]);
  });
});
