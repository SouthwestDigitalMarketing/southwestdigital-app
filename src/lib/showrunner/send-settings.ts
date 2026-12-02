import type { SendSettings } from "@/lib/showrunner/production";

const KEY = "showrunner.sendSettings";

/** Both on unless Tom turned one off (Tom, 2026-12-02: Wi-Fi only by default; he runs Full auto). */
export const DEFAULT_SEND_SETTINGS: SendSettings = { auto: true, wifiOnly: true };

/** Saved settings text as stored, or null when storage is empty or blocked (for useSyncExternalStore). */
export function storedSendSettings(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Full auto and Wi-Fi only from the saved text; defaults for anything missing or unreadable. */
export function parseSendSettings(raw: string | null): SendSettings {
  try {
    const saved = JSON.parse(raw ?? "null") as Partial<SendSettings> | null;
    return {
      auto: typeof saved?.auto === "boolean" ? saved.auto : DEFAULT_SEND_SETTINGS.auto,
      wifiOnly: typeof saved?.wifiOnly === "boolean" ? saved.wifiOnly : DEFAULT_SEND_SETTINGS.wifiOnly,
    };
  } catch {
    return DEFAULT_SEND_SETTINGS;
  }
}

/** The last Full auto and Wi-Fi only picks on this phone. */
export function readSendSettings(): SendSettings {
  return parseSendSettings(storedSendSettings());
}

export function saveSendSettings(settings: SendSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private window or blocked storage: the switches still apply to this send.
  }
}
