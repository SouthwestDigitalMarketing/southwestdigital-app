import "server-only";

import type { Heard } from "./songs";

/**
 * "What's playing?" (Tom, 2026-12-10): a few seconds of microphone audio to AudD (Tom's pick), which
 * names the song and, through Apple Music and Spotify, its genre and release year.
 * Key: AUDD_API_TOKEN (AudD dashboard). Without it AudD answers a handful of test lookups a day.
 */
export type Recognition = { heard: Heard | null; error?: string };

type AudDResult = {
  title?: string;
  artist?: string;
  release_date?: string;
  apple_music?: { genreNames?: string[]; releaseDate?: string };
  spotify?: { album?: { release_date?: string } };
};

export function readAudD(body: unknown): Recognition {
  const data = body as { status?: string; result?: AudDResult | null; error?: { error_message?: string } };
  if (data?.status !== "success") return { heard: null, error: data?.error?.error_message ? `AudD: ${data.error.error_message}` : "The song service did not answer." };
  const r = data.result;
  if (!r?.title) return { heard: null };
  const date = r.release_date || r.apple_music?.releaseDate || r.spotify?.album?.release_date || "";
  const year = Number.parseInt(date.slice(0, 4), 10);
  return {
    heard: {
      title: r.title.slice(0, 160),
      artist: (r.artist ?? "").slice(0, 160),
      genres: (r.apple_music?.genreNames ?? []).slice(0, 5),
      year: Number.isFinite(year) ? year : null,
    },
  };
}

export async function recognize(audio: Blob, fetcher: typeof fetch = fetch): Promise<Recognition> {
  const form = new FormData();
  const token = process.env.AUDD_API_TOKEN;
  if (token) form.set("api_token", token);
  form.set("return", "apple_music,spotify");
  form.set("file", audio, "clip.webm");
  try {
    const res = await fetcher("https://api.audd.io/", { method: "POST", body: form, signal: AbortSignal.timeout(20_000) });
    return readAudD(await res.json());
  } catch {
    return { heard: null, error: "The song service did not answer. Try again." };
  }
}
