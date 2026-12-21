import { describe, expect, it } from "vitest";
import type { RunItem } from "./build";
import { linkKinds, shortSopTitle, sopPathFor, trustOf, type KindState, type SopIndex } from "./kinds";

const sops: SopIndex = new Map([
  ["sops/sop-monthly-close.md", { title: "SOP — monthly close in Double", sha: "v1" }],
  ["sops/sop-bank-feed-review.md", { title: "SOP — bank feeds", sha: "b1" }],
]);

function state(over: Partial<KindState>): KindState {
  return { key: "duty:monthly-close", sopPath: null, trust: "manual", trustedAt: null, trustedBy: null, trustedSha: null, priority: null, ...over };
}

function row(kind: string | null): RunItem {
  return {
    id: "x",
    source: "duty",
    title: "Row",
    who: null,
    owner: "auto",
    ownerDetail: null,
    dueOn: null,
    state: "due",
    href: "/run-sheet/x",
    sourceHref: null,
    kind,
    pane: null,
    clients: [],
    sop: null,
    trusted: false,
    priority: "normal",
    prioritySetBy: "default",
    priorityReason: "",
    priorityMoved: null,
    since: null,
    detail: null,
    agent: null,
  };
}

describe("sopPathFor", () => {
  it("uses the built-in link, an override, or an on-purpose none", () => {
    expect(sopPathFor("duty:monthly-close", undefined)).toBe("sops/sop-monthly-close.md");
    expect(sopPathFor("duty:monthly-close", state({ sopPath: "sops/sop-bank-feed-review.md" }))).toBe(
      "sops/sop-bank-feed-review.md",
    );
    expect(sopPathFor("duty:monthly-close", state({ sopPath: "" }))).toBeNull();
    expect(sopPathFor("task:42", undefined)).toBeNull();
  });
});

describe("trustOf", () => {
  it("is trusted only for the SOP version Tom trusted", () => {
    expect(trustOf("task:42", undefined, sops)).toBe("none");
    expect(trustOf("duty:monthly-close", undefined, sops)).toBe("manual");
    expect(trustOf("duty:monthly-close", state({ trust: "trusted", trustedSha: "v1" }), sops)).toBe("trusted");
    expect(trustOf("duty:monthly-close", state({ trust: "trusted", trustedSha: "v0" }), sops)).toBe("stale");
  });

  it("an SOP not synced yet cannot be trusted", () => {
    const empty: SopIndex = new Map();
    expect(trustOf("duty:monthly-close", state({ trust: "trusted", trustedSha: "v1" }), empty)).toBe("none");
  });
});

describe("linkKinds", () => {
  it("puts the SOP and trust on rows and leaves agent rows alone", () => {
    const kinds = new Map([["duty:monthly-close", state({ trust: "trusted", trustedSha: "v1" })]]);
    const [close, feeds, task, agent] = linkKinds(
      [row("duty:monthly-close"), row("duty:daily-bank-feeds"), row("task:7"), row(null)],
      kinds,
      sops,
    );
    expect(close).toMatchObject({ sop: { path: "sops/sop-monthly-close.md" }, trusted: true });
    expect(feeds).toMatchObject({ sop: { path: "sops/sop-bank-feed-review.md" }, trusted: false });
    expect(task).toMatchObject({ sop: null, trusted: false });
    expect(agent.sop).toBeNull();
  });
});

describe("linkKinds priority", () => {
  it("uses Tom's priority for the kind, else keeps the row's default", () => {
    const kinds = new Map([
      ["duty:monthly-close", state({ priority: "high" })],
      ["task:9", state({ key: "task:9", priority: "nonsense" })],
    ]);
    const urgentTask = { ...row("task:9"), priority: "urgent" as const };
    const [close, task, other] = linkKinds([row("duty:monthly-close"), urgentTask, row("task:1")], kinds, sops);
    expect(close.priority).toBe("high");
    expect(task.priority).toBe("urgent");
    expect(other.priority).toBe("normal");
  });
});

describe("shortSopTitle", () => {
  it("drops the SOP prefix", () => {
    expect(shortSopTitle("SOP — monthly close in Double")).toBe("monthly close in Double");
    expect(shortSopTitle("SOP: the client file")).toBe("the client file");
    expect(shortSopTitle("Agent teams")).toBe("Agent teams");
  });
});
