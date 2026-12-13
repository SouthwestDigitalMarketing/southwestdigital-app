/**
 * Chord charts and Nashville numbers for Music songs (Tom, 2026-12-10). Same rules as the
 * backing-track videos (ripley:~/Music/setlist-backing/video.py): numbers count from the major key,
 * minor keys from the relative major, unless the song names another key to count from
 * (minor blues from the minor root). One bar is four beats; "A E" is two half-bar chords.
 *
 * Chart text, one section per line:
 *   Intro: F#m | A E | F#m | A E
 *   Pre-chorus: D | D | B | B
 *   End: F#m          (the final hit)
 */

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY: Record<string, number[]> = {
  "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], "5": [0, 7],
  sus4: [0, 5, 7], sus: [0, 5, 7], sus2: [0, 2, 7], add9: [0, 4, 7, 14], "6": [0, 4, 7, 9], "9": [0, 4, 7, 10, 14],
  min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], m6: [0, 3, 7, 9], m9: [0, 3, 7, 10, 14], "13": [0, 4, 7, 10, 21],
};
const DEGREE = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];
const SUFFIX: Record<string, string> = {
  "0,4,7": "", "0,3,7": "m", "0,4,7,10": "⁷", "0,3,7,10": "m⁷", "0,4,7,11": "maj⁷", "0,7": "", "0,5,7": "sus",
  "0,2,7": "sus2", "0,4,7,14": "add9", "0,4,7,9": "⁶", "0,4,7,10,14": "⁹", "0,3,6": "°", "0,4,8": "+",
  "0,3,7,9": "m⁶", "0,3,7,10,14": "m⁹", "0,4,7,10,21": "¹³",
};
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const NO_CHORD = "N.C.";

function pitch(name: string): number | null {
  const m = name.match(/^([A-G])([#b]?)$/);
  if (!m) return null;
  return (NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
}

/** "F#m7" -> root, intervals and bass; "D/F#" puts F# in the bass. Null when it is not a chord we know. */
export function parseChord(chord: string): { root: number; intervals: number[]; bass: number } | null {
  const [main, slash] = chord.split("/");
  const m = main.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return null;
  const root = pitch(m[1]);
  const intervals = QUALITY[m[2]];
  if (root === null || !intervals) return null;
  const bass = slash ? pitch(slash) : root;
  if (bass === null) return null;
  return { root, intervals, bass };
}

/** The pitch the numbers count from: the numbers key if set, else the key (minor -> relative major). */
export function tonicOf(key: string, numbersKey = ""): { pc: number; name: string } | null {
  const k = (numbersKey || key).trim();
  const m = k.match(/^([A-G][#b]?)(m?)$/);
  if (!m) return null;
  const root = pitch(m[1]);
  if (root === null) return null;
  // A numbers key is used as given ("Gm" counts from G); a minor song key counts from its relative major.
  const pc = m[2] && !numbersKey ? (root + 3) % 12 : root;
  return { pc, name: NAMES[pc] };
}

export function nashville(chord: string, tonic: number): string {
  if (chord === NO_CHORD) return NO_CHORD;
  const c = parseChord(chord);
  if (!c) return chord;
  let n = DEGREE[(c.root - tonic + 12) % 12] + (SUFFIX[c.intervals.join(",")] ?? "");
  if (c.bass !== c.root) n += "/" + DEGREE[(c.bass - tonic + 12) % 12];
  return n;
}

export type ChartSection = { name: string; bars: Array<[string, string]> };
export type Chart = { sections: ChartSection[]; end: string | null; problems: string[] };

/** Reads chart text. Unknown chords are kept as typed and listed in `problems`. */
export function parseChart(text: string): Chart {
  const sections: ChartSection[] = [];
  const problems: string[] = [];
  let end: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([^:|]+):\s*(.*)$/);
    const name = m ? m[1].trim() : sections.at(-1)?.name ?? "Song";
    const body = m ? m[2] : line;
    const bars = body.split("|").map((b) => b.trim()).filter(Boolean).map((b): [string, string] => {
      const chords = b.split(/\s+/);
      for (const c of chords) if (c !== NO_CHORD && !parseChord(c)) problems.push(c);
      return [chords[0], chords[1] ?? chords[0]];
    });
    if (/^end$/i.test(name)) {
      end = bars[0]?.[0] ?? null;
      continue;
    }
    if (bars.length) sections.push({ name, bars });
  }
  return { sections, end, problems: [...new Set(problems)] };
}

export type TimedBar = { index: number; at: number; section: string; chords: [string, string]; end: boolean };
export type ChartLine = { section: string; firstOfSection: boolean; bars: number[] };

export function barSeconds(tempo: number): number {
  return 240 / tempo;
}

/**
 * Every bar with its start time, and the display lines (a new line at each section, at most four bars),
 * the way the backing-track videos lay them out. Bar 1 starts at `firstBarAt`, else after the count-in.
 */
export function timeline(chart: Chart, tempo: number, countIn = 1, firstBarAt: number | null = null): { bars: TimedBar[]; lines: ChartLine[] } {
  const len = barSeconds(tempo);
  const start = firstBarAt ?? countIn * len;
  const bars: TimedBar[] = [];
  for (const section of chart.sections) {
    for (const chords of section.bars) bars.push({ index: bars.length, at: start + bars.length * len, section: section.name, chords, end: false });
  }
  if (chart.end) bars.push({ index: bars.length, at: start + bars.length * len, section: "End", chords: [chart.end, chart.end], end: true });
  const lines: ChartLine[] = [];
  for (const bar of bars) {
    const last = lines.at(-1);
    if (last && last.section === bar.section && last.bars.length < 4 && !bar.end) last.bars.push(bar.index);
    else lines.push({ section: bar.section, firstOfSection: !last || last.section !== bar.section, bars: [bar.index] });
  }
  return { bars, lines };
}

/** The bar playing at `seconds`, or -1 during the count-in. */
export function barAt(bars: TimedBar[], seconds: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].at <= seconds) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** What one bar shows: "6m", or "4  5" for two half-bar chords. */
export function barLabel(chords: [string, string], tonic: number | null): string {
  const [a, b] = tonic === null ? chords : chords.map((c) => nashville(c, tonic));
  return a === b ? a : `${a}  ${b}`;
}

/**
 * Lyrics as Tom pastes them: a section name line ("Verse 1:") then one line per chart line.
 * Same rule as video.py: inside each run of a section, line k gets that section's lyric k, so a
 * repeated "Chorus" shows the chorus words again.
 */
export function parseLyrics(text: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^\[?([^:\]]{1,40})\]?:?$/);
    if (head && (line.endsWith(":") || line.startsWith("["))) {
      current = [];
      sections.set(head[1].trim().toLowerCase(), current);
      continue;
    }
    if (line && current) current.push(line);
  }
  return sections;
}

/** The lyric for each display line, or "" where there is none. */
export function lineLyrics(lines: ChartLine[], lyrics: Map<string, string[]>): string[] {
  let k = 0;
  return lines.map((line, n) => {
    k = line.firstOfSection || n === 0 ? 0 : k + 1;
    return lyrics.get(line.section.toLowerCase())?.[k] ?? "";
  });
}

/** Distinct chords in a chart, in the order they first appear (for the chord-shape diagrams). */
export function chordsIn(chart: Chart): string[] {
  const seen = new Set<string>();
  for (const section of chart.sections) for (const bar of section.bars) for (const c of bar) if (c !== NO_CHORD) seen.add(c);
  if (chart.end && chart.end !== NO_CHORD) seen.add(chart.end);
  return [...seen];
}
