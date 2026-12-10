import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./actions", () => ({ changeListAction: vi.fn() }));

const { ListClient, NewListForm } = await import("./ListsClient");

describe("set list screens", () => {
  it("offers only the suggested occasions not made yet", () => {
    const html = renderToStaticMarkup(createElement(NewListForm, { taken: ["blues night"] }));
    expect(html).toContain("Make the list");
    expect(html).not.toContain(">Blues night<");
    for (const name of ["Christmas", "Open mic jam", "Top 40"]) expect(html).toContain(`>${name}<`);
  });

  it("shows songs numbered in play order with their notes", () => {
    const html = renderToStaticMarkup(createElement(ListClient, { list: { id: "b", name: "Blues night", songs: [
      { id: "1", title: "Pride and Joy", artist: "Stevie Ray Vaughan", note: "Key of E" },
      { id: "2", title: "The Thrill Is Gone", artist: "", note: "" },
    ] } }));
    expect(html).toContain("Blues night");
    expect(html).toContain("2 songs, in play order");
    expect(html).toMatch(/1\.<\/span>[^]*Pride and Joy[^]*Key of E[^]*2\.<\/span>[^]*The Thrill Is Gone/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Move Pride and Joy up"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Move The Thrill Is Gone down"/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="Move Pride and Joy down"/);
    expect(html).toContain("Add songs");
  });
});
