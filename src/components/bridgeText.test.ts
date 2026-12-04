import { describe, expect, it } from "vitest";
import { lastMessageText } from "./bridgeText";

describe("lastMessageText", () => {
  const now = Date.parse("2026-12-04T20:00:00Z");
  it("says when nothing has arrived", () => {
    expect(lastMessageText(null, now)).toBe("no msg yet");
  });
  it("uses minutes, then hours, then the date", () => {
    expect(lastMessageText("2026-12-04T19:59:40Z", now)).toBe("msg just now");
    expect(lastMessageText("2026-12-04T19:57:00Z", now)).toBe("msg 3 min ago");
    expect(lastMessageText("2026-12-04T16:00:00Z", now)).toBe("msg 4 h ago");
    expect(lastMessageText("2026-12-01T16:00:00Z", now)).toBe("msg Dec 1");
  });
});
