"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { barAt, barLabel, barSeconds, lineLyrics, parseChart, parseLyrics, timeline, tonicOf } from "@/lib/music/chart";
import { youtubeId } from "@/lib/music/songs";
import type { SongView } from "@/lib/music/data";
import { setFirstBarAction } from "../actions";

/** The bits of the YouTube IFrame API stage mode uses. */
type YTPlayer = {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, allowSeekAhead: boolean): void; getCurrentTime(): number;
  getPlayerState(): number; loadVideoById(id: string): void; cueVideoById(id: string): void; destroy(): void;
};
type YTNamespace = { Player: new (el: HTMLElement, opts: unknown) => YTPlayer; PlayerState: { ENDED: number; PLAYING: number } };
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

let ytLoading: Promise<YTNamespace> | null = null;
function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  ytLoading ??= new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(window.YT!); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return ytLoading;
}

/** A short click for the count-in when a song has no backing track. */
function click(ctx: AudioContext, at: number, accent: boolean) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  gain.gain.setValueAtTime(0.5, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.07);
}

const ROWS = [-1, 0, 1, 2, 3];

export function StageClient({ listId, name, songs, start }: { listId: string | null; name: string; songs: SongView[]; start: number }) {
  const [index, setIndex] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [bar, setBar] = useState(-1);
  const [letters, setLetters] = useState(false);
  const [bigVideo, setBigVideo] = useState(false);
  const [firstBar, setFirstBar] = useState<Record<string, number | null>>({});
  const [ready, setReady] = useState(false);
  const song = songs[index];
  const video = youtubeId(song.backingUrl);
  const firstBarAt = song.id in firstBar ? firstBar[song.id] : song.firstBarAt;

  const { bars, lines, tonic, words } = useMemo(() => {
    const laid = timeline(parseChart(song.chart), song.tempo ?? 120, song.countIn, firstBarAt);
    return { ...laid, tonic: tonicOf(song.key, song.numbersKey), words: lineLyrics(laid.lines, parseLyrics(song.lyrics)) };
  }, [song, firstBarAt]);
  const lineOf = useMemo(() => {
    const map = new Map<number, number>();
    lines.forEach((line, n) => line.bars.forEach((b) => map.set(b, n)));
    return map;
  }, [lines]);

  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const clock = useRef<{ started: number; offset: number } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const wake = useRef<{ release(): Promise<void> } | null>(null);

  const now = useCallback((): number => {
    if (video && player.current) return player.current.getCurrentTime();
    if (clock.current) return clock.current.offset + (performance.now() - clock.current.started) / 1000;
    return 0;
  }, [video]);

  // The YouTube player lives for the whole session; each song cues its own video.
  useEffect(() => {
    if (!video || !holder.current) return;
    let cancelled = false;
    if (player.current) {
      setReady(true);
      if (playing) player.current.loadVideoById(video); else player.current.cueVideoById(video);
      return;
    }
    const mount = document.createElement("div");
    holder.current.appendChild(mount);
    loadYouTube().then((YT) => {
      if (cancelled) return;
      player.current = new YT.Player(mount, {
        videoId: video,
        host: "https://www.youtube-nocookie.com",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: { data: number }) => {
            setPlaying(e.data === YT.PlayerState.PLAYING);
            if (e.data === YT.PlayerState.ENDED) setEnded(true);
          },
        },
      });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new song only cues; the player is made once
  }, [video]);

  useEffect(() => () => { player.current?.destroy(); player.current = null; }, []);

  // Follow the music: light the bar playing now.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const t = now();
      setBar(barAt(bars, t));
      if (!video && clock.current && bars.length && t > bars[bars.length - 1].at + barSeconds(song.tempo ?? 120)) {
        clock.current = null;
        setPlaying(false);
        setEnded(true);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [bars, now, video, song.tempo]);

  const keepAwake = async () => {
    try { wake.current ??= await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch { /* not offered on this phone */ }
  };
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible" && wake.current) { wake.current = null; void keepAwake(); } };
    document.addEventListener("visibilitychange", again);
    return () => { document.removeEventListener("visibilitychange", again); void wake.current?.release(); };
  }, []);

  const go = () => {
    void keepAwake();
    setEnded(false);
    if (video) {
      if (playing) player.current?.pauseVideo(); else player.current?.playVideo();
      return;
    }
    if (clock.current) {
      clock.current = null;
      setPlaying(false);
      return;
    }
    // No backing track: the chart runs at the tempo after a clicked count-in.
    audio.current ??= new AudioContext();
    const ctx = audio.current;
    const beat = 60 / (song.tempo ?? 120);
    const lead = firstBarAt ?? song.countIn * 4 * beat;
    for (let b = 0; b * beat < lead - 0.01; b++) click(ctx, ctx.currentTime + 0.05 + b * beat, b % 4 === 0);
    clock.current = { started: performance.now() + 50, offset: 0 };
    setPlaying(true);
  };

  const moveTo = (next: number) => {
    if (next < 0 || next >= songs.length) return;
    clock.current = null;
    setEnded(false);
    setBar(-1);
    if (!youtubeId(songs[next].backingUrl)) { player.current?.pauseVideo(); setPlaying(false); }
    setIndex(next);
  };

  const restart = () => {
    setEnded(false);
    if (video) { player.current?.seekTo(0, true); player.current?.playVideo(); } else { clock.current = null; setPlaying(false); go(); }
  };

  /** Tap on the downbeat of bar 1: the chart lines up with someone else's backing track, and remembers it. */
  const sync = () => {
    const at = Math.max(0, now());
    setFirstBar((m) => ({ ...m, [song.id]: at }));
    void setFirstBarAction(song.id, at);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Bluetooth page-turner pedals send arrows or Page Up/Down.
      if (e.key === " ") { e.preventDefault(); go(); }
      if (e.key === "ArrowRight" || e.key === "PageDown") moveTo(index + 1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") moveTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const current = bar >= 0 ? lineOf.get(bar) ?? 0 : 0;
  const nextSong = songs[index + 1];
  const exit = listId ? `/music/lists/${listId}` : `/music/songs/${song.id}`;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-[#15171c] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-3 py-2 text-sm">
        <Link href={exit} className="rounded border border-white/20 px-2 py-1 text-slate-300">✕ Exit</Link>
        <span className="text-slate-400">{name}{songs.length > 1 ? ` · ${index + 1} of ${songs.length}` : ""}</span>
        <span className="ml-auto text-slate-400">
          {[tonic ? `Numbers in ${tonic.name}` : "", song.key && `key ${song.key}`, song.tempo && `${song.tempo} BPM`].filter(Boolean).join(" · ")}
        </span>
      </header>

      <div className="px-4 pt-3">
        <h1 className="text-[clamp(1.5rem,5vw,3rem)] font-bold leading-tight">{song.title}</h1>
        {song.artist ? <p className="text-[clamp(1rem,2.5vw,1.5rem)] text-slate-400">{song.artist}</p> : null}
      </div>

      <main className="relative min-h-0 flex-1 overflow-hidden px-4">
        {lines.length ? (
          <div className="mt-2 space-y-2">
            {ROWS.map((off) => {
              const n = current + off;
              const line = lines[n];
              if (!line) return <div key={off} className="min-h-[clamp(3rem,11vh,7rem)]" />;
              return (
                <div
                  key={`${n}`}
                  className={`grid min-h-[clamp(3rem,11vh,7rem)] grid-cols-[minmax(4rem,7rem)_repeat(4,minmax(0,1fr))] items-center gap-x-2 rounded-lg px-2 ${off === 0 ? "bg-[#20262a]" : ""} ${off < 0 ? "opacity-40" : off > 0 ? "opacity-75" : ""}`}
                >
                  <span className={`truncate text-[clamp(0.8rem,2.2vw,1.4rem)] font-semibold ${off === 0 && line.firstOfSection ? "text-[#FFD733]" : "text-slate-300"}`}>
                    {line.firstOfSection ? line.section : ""}
                    {n === 0 && bar < 0 ? <span className="block text-[#FFD733]">Count-in</span> : null}
                  </span>
                  {line.bars.map((i) => (
                    <span key={i} className={`border-l border-white/15 pl-2 text-[clamp(1.6rem,7vw,4.5rem)] font-bold tabular-nums leading-none ${i === bar ? "text-[#FFD733]" : ""}`}>
                      {barLabel(bars[i].chords, letters || !tonic ? null : tonic.pc)}
                      {bars[i].end ? <span className="ml-2 text-[0.4em] font-normal text-slate-400">(end)</span> : null}
                    </span>
                  ))}
                  {words[n] ? <span className="col-start-2 col-end-6 truncate text-[clamp(0.9rem,2.6vw,1.6rem)] italic leading-tight text-slate-200">{words[n]}</span> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 max-w-3xl whitespace-pre-wrap text-[clamp(1.1rem,3vw,2rem)] text-slate-200">
            {song.notes || "No chart yet. Add one on the song page."}
          </div>
        )}

        {ended ? (
          <div className="absolute inset-x-4 bottom-4 rounded-xl bg-black/80 p-4 text-center">
            {nextSong ? (
              <button type="button" onClick={() => moveTo(index + 1)} className="w-full rounded-lg bg-emerald-700 px-4 py-4 text-[clamp(1.2rem,4vw,2rem)] font-bold">
                Next: {nextSong.title} ▶
              </button>
            ) : <p className="text-xl">End of the set.</p>}
          </div>
        ) : null}

        {/* Always mounted so the one YouTube player survives songs without a backing track. */}
        <div
          ref={holder}
          className={`absolute right-3 top-2 overflow-hidden rounded-lg border border-white/10 bg-black [&>*]:h-full [&>*]:w-full ${video ? "" : "hidden"} ${bigVideo ? "h-[60vh] w-[min(90vw,107vh)]" : "h-[135px] w-[240px]"}`}
        />
      </main>

      <footer className="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-3">
        <button type="button" disabled={index === 0} onClick={() => moveTo(index - 1)} className="rounded-lg border border-white/20 px-4 py-3 text-lg disabled:opacity-30">◀ Back</button>
        <button type="button" onClick={go} disabled={Boolean(video) && !ready} className="min-w-32 flex-1 rounded-lg bg-emerald-700 px-6 py-3 text-2xl font-bold disabled:opacity-50">
          {playing ? "❚❚ Pause" : "▶ Go"}
        </button>
        <button type="button" disabled={index >= songs.length - 1} onClick={() => moveTo(index + 1)} className="rounded-lg border border-white/20 px-4 py-3 text-lg disabled:opacity-30">Next ▶</button>
        <span className="flex w-full flex-wrap gap-2 text-sm text-slate-300 sm:ml-auto sm:w-auto">
          <button type="button" onClick={restart} className="rounded border border-white/20 px-3 py-2">↺ Restart</button>
          {lines.length ? <button type="button" onClick={() => setLetters((v) => !v)} className="rounded border border-white/20 px-3 py-2">{letters ? "Numbers" : "Chords"}</button> : null}
          {video && lines.length ? (
            <button type="button" onClick={sync} disabled={!playing} title="Tap on the first beat of bar 1 to line the chart up with this track" className="rounded border border-white/20 px-3 py-2 disabled:opacity-40">
              Tap on bar 1
            </button>
          ) : null}
          {video ? <button type="button" onClick={() => setBigVideo((v) => !v)} className="rounded border border-white/20 px-3 py-2">{bigVideo ? "Small video" : "Big video"}</button> : null}
        </span>
      </footer>
    </div>
  );
}
