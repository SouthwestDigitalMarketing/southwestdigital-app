import { describe, expect, it } from "vitest";
import { DEFAULT_SEND_SETTINGS, parseSendSettings } from "./send-settings";

describe("parseSendSettings", () => {
  it("defaults to Full auto and Wi-Fi only on", () => {
    expect(parseSendSettings(null)).toEqual({ auto: true, wifiOnly: true });
    expect(DEFAULT_SEND_SETTINGS.wifiOnly).toBe(true);
  });

  it("keeps what Tom turned off and ignores junk", () => {
    expect(parseSendSettings('{"auto":false,"wifiOnly":false}')).toEqual({ auto: false, wifiOnly: false });
    expect(parseSendSettings('{"wifiOnly":"no"}')).toEqual({ auto: true, wifiOnly: true });
    expect(parseSendSettings("not json")).toEqual({ auto: true, wifiOnly: true });
  });
});
