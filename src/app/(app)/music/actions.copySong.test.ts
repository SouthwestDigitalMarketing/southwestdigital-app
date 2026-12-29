import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory list rows stand in for the database; the action runs against them.
type Row = { listId: string; songId: string; position: number; brandId: string };
const state = vi.hoisted(() => ({ rows: [] as Row[], lists: new Set<string>(), locks: [] as string[] }));

const tx = {
  $queryRaw: vi.fn(async (_parts: TemplateStringsArray, listId: string) => {
    state.locks.push(listId);
    return state.lists.has(listId) ? [{ id: listId }] : [];
  }),
  musicListSong: {
    findFirst: vi.fn(async ({ where }: { where: { listId: string; songId: string } }) =>
      state.rows.find((r) => r.listId === where.listId && r.songId === where.songId) ?? null),
    findMany: vi.fn(async ({ where }: { where: { listId: string } }) =>
      state.rows.filter((r) => r.listId === where.listId).sort((a, b) => a.position - b.position).map((r) => ({ songId: r.songId }))),
    createMany: vi.fn(async ({ data }: { data: Row[] }) => { state.rows.push(...data); }),
    deleteMany: vi.fn(async ({ where }: { where: { listId: string; songId: string | { in: string[] } } }) => {
      const hit = (id: string) => (typeof where.songId === "string" ? id === where.songId : where.songId.in.includes(id));
      const before = state.rows.length;
      state.rows = state.rows.filter((r) => !(r.listId === where.listId && hit(r.songId)));
      return { count: before - state.rows.length };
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

const { copySongToListAction, removeSongsFromListAction, sendSongsToListAction } = await import("./actions");

const order = (listId: string) => state.rows.filter((r) => r.listId === listId).sort((a, b) => a.position - b.position).map((r) => r.songId);
const put = (listId: string, songIds: string[]) => songIds.forEach((songId, position) => state.rows.push({ listId, songId, position, brandId: "brand-a" }));

beforeEach(() => {
  state.rows = [];
  state.lists = new Set(["blues", "wedding"]);
  state.locks = [];
  put("blues", ["refugee", "tush", "la-grange"]);
  put("wedding", ["mustang-sally"]);
});

describe("copySongToListAction", () => {
  it("copy: adds the song to the end of the other list and leaves this list alone", async () => {
    expect(await copySongToListAction("blues", "tush", "wedding")).toEqual({ added: 1 });
    expect(order("wedding")).toEqual(["mustang-sally", "tush"]);
    expect(order("blues")).toEqual(["refugee", "tush", "la-grange"]);
  });

  it("move: adds it to the other list and closes the gap on this one", async () => {
    expect(await copySongToListAction("blues", "tush", "wedding", true)).toEqual({ added: 1 });
    expect(order("wedding")).toEqual(["mustang-sally", "tush"]);
    expect(order("blues")).toEqual(["refugee", "la-grange"]);
    expect(state.rows.filter((r) => r.listId === "blues").map((r) => r.position).sort()).toEqual([0, 1]);
  });

  it("a song already on the other list is not doubled; a move still takes it off this one", async () => {
    put("wedding", ["refugee"]);
    expect(await copySongToListAction("blues", "refugee", "wedding")).toEqual({ added: 0 });
    expect(order("wedding")).toEqual(["mustang-sally", "refugee"]);
    expect(await copySongToListAction("blues", "refugee", "wedding", true)).toEqual({ added: 0 });
    expect(order("blues")).toEqual(["tush", "la-grange"]);
  });

  it("locks both lists in a fixed order whichever way the song goes", async () => {
    await copySongToListAction("wedding", "mustang-sally", "blues");
    const first = state.locks.slice(0, 2);
    state.locks = [];
    await copySongToListAction("blues", "tush", "wedding");
    expect(state.locks.slice(0, 2)).toEqual(first);
    expect(first).toEqual(["blues", "wedding"]);
  });

  it("refuses the same list, a song not on the list, and a list that is gone", async () => {
    expect(await copySongToListAction("blues", "tush", "blues")).toEqual({ error: "Pick a different list." });
    expect(await copySongToListAction("blues", "mustang-sally", "wedding")).toEqual({ error: "That song is no longer on the list." });
    expect(await copySongToListAction("blues", "tush", "gone")).toEqual({ error: "That list is gone. Reload the page." });
    expect(order("blues")).toEqual(["refugee", "tush", "la-grange"]);
  });
});

describe("bulk: sendSongsToListAction and removeSongsFromListAction", () => {
  it("moves several songs in this list's order, whatever order they were picked in", async () => {
    expect(await sendSongsToListAction("blues", ["la-grange", "refugee"], "wedding", true)).toEqual({ added: 2 });
    expect(order("wedding")).toEqual(["mustang-sally", "refugee", "la-grange"]);
    expect(order("blues")).toEqual(["tush"]);
    expect(state.rows.find((r) => r.listId === "blues")?.position).toBe(0);
  });

  it("copies only the picked songs still on the list, and skips ones already on the other", async () => {
    put("wedding", ["tush"]);
    expect(await sendSongsToListAction("blues", ["tush", "la-grange", "not-here"], "wedding")).toEqual({ added: 1 });
    expect(order("wedding")).toEqual(["mustang-sally", "tush", "la-grange"]);
    expect(order("blues")).toEqual(["refugee", "tush", "la-grange"]);
  });

  it("refuses when none of the picked songs are on the list, or nothing is picked", async () => {
    expect(await sendSongsToListAction("blues", ["x", "y"], "wedding")).toEqual({ error: "Those songs are no longer on the list." });
    expect(await sendSongsToListAction("blues", [], "wedding")).toEqual({ error: "Pick at least one." });
  });

  it("removes several songs and closes the gaps", async () => {
    expect(await removeSongsFromListAction("blues", ["refugee", "la-grange"])).toEqual({ added: 2 });
    expect(order("blues")).toEqual(["tush"]);
    expect(state.rows.find((r) => r.listId === "blues")?.position).toBe(0);
  });
});
