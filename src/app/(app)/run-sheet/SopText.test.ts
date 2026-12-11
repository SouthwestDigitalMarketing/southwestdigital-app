import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SopText } from "./SopText";

const html = (body: string) => renderToStaticMarkup(createElement(SopText, { body }));

describe("SopText", () => {
  it("joins lines wrapped in the file into one paragraph and keeps links as words", () => {
    expect(html("Part of the [[handbook]]. Read it when\nnew-client onboarding.")).toBe(
      '<div class="text-sm leading-relaxed text-slate-700"><p class="my-2">Part of the handbook. Read it when new-client onboarding.</p></div>',
    );
  });

  it("continues an indented list line and never injects HTML", () => {
    const out = html("- first\n  still first\n- <script>alert(1)</script>");
    expect(out).toContain("<li>first still first</li>");
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain("<script>");
  });
});
