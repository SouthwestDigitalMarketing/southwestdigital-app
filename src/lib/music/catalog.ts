/**
 * Songs we already built backing tracks for (ripley:~/Music/setlist-backing, Tom 2026-11-29), with their
 * charts from songs.py and the "Set List Backing Tracks" videos. Refugee is public; the ZZ Top videos are
 * Unlisted until Tom approves each chart. Charts are chords only, never lyrics.
 */
export type CatalogSong = { title: string; artist: string; key: string; numbersKey: string; tempo: number; feel: string; backingUrl: string; chart: string };

export const BACKING_CATALOG: CatalogSong[] = [
  {
    title: "Refugee", artist: "Tom Petty and the Heartbreakers", key: "F#m", numbersKey: "",
    tempo: 120, feel: "straight", backingUrl: "https://youtu.be/KgFsm2F_300",
    chart: `Intro: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Verse 1: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Pre-chorus: D | D | B | B
Chorus: F#m | A E | F#m | A E
Verse 2: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Pre-chorus: D | D | B | B
Chorus: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Bridge: D | D | A | A | D | D | E | E
Solo: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Verse 3: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Pre-chorus: D | D | B | B
Chorus: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Chorus: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Outro: F#m | A E | F#m | A E | F#m | A E | F#m | A E
End: F#m`,
  },
  {
    title: "Tush", artist: "ZZ Top", key: "G", numbersKey: "",
    tempo: 146, feel: "shuffle", backingUrl: "https://youtu.be/OyQeBa95Nzs",
    chart: `Intro: G | G
Intro: G | G | G | G
Verse 1: G | G | G | G | C | C | G | G | D | C | G | G D
Verse 2: G | G | G | G | C | C | G | G | D | C | G | G D
Solo: G | G | G | G | C | C | G | G | D | C | G | G D | G | G | G | G | C | C | G | G | D | C | G | G D
Verse 3: G | G | G | G | C | C | G | G | D | C | G | G D
Outro: G | G | G | G | C | C | G | G | D | C
Stop: G | N.C.
End: G`,
  },
  {
    title: "La Grange", artist: "ZZ Top", key: "A", numbersKey: "",
    tempo: 162, feel: "shuffle", backingUrl: "https://youtu.be/Sj_-JYJivaw",
    chart: `Intro: A | A | A | A | A | A | A | A
Verse 1: A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A
Interlude: A | A | A | A | A | A | A | A
Verse 2: A | A | A | A | A | A | A | A | A | A | A | A | A | A | A
Stop: A
Solo 1: C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C
Break: G | F# | F | A | G | F# | F | A
Riff: A | A | A | A
Solo 2: A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A
End: A`,
  },
  {
    title: "Jesus Just Left Chicago", artist: "ZZ Top", key: "G", numbersKey: "",
    tempo: 72, feel: "slow12", backingUrl: "https://youtu.be/kGUaD8hHIoo",
    chart: `Intro: G C/G | G C/G
Verse 1: G C/G | G C/G | G C/G | G C/G | C F/C | C F/C | G C/G | G C/G | G C/G | A5 B5 | G | G
Verse 2: G C/G | G C/G | G C/G | G C/G | C F/C | C F/C | G C/G | G C/G | G C/G | A5 B5 | G | G | G
Solo: G | G | G | G | C | C | G | G | A5 B5 | G | G | G | G
Verse 3: G C/G | G C/G | G C/G | G C/G | C F/C | C F/C | G C/G | G C/G | A5 B5 | G | G | G | G
Outro: G | G | G | G | C | C | G | G | A5 B5 | G | G | G
End: G`,
  },
  {
    title: "Waitin' for the Bus", artist: "ZZ Top", key: "A", numbersKey: "",
    tempo: 100, feel: "shuffle", backingUrl: "https://youtu.be/zJkxzBqR270",
    chart: `Intro: A5 | A5 | A5
Intro: A5
Verse 1: A5 | A5 | A5 | A5 | A5 | A5 | D5 | D5 | A5 | A5 | E | F#m G5
Verse 2: A5 | A5 | A5 | A5 | A5 | A5 | D5 | D5 | A5 | A5 | E | F#m G5 | A5 D5
Harp solo: A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5 | A5
Guitar solo: G5 | G5 | G5 | G5 | G5 | G5 | G5 | G5 | E5 | E5 | E5 | E5
Stop: A5
Intro: A5
Verse 3: A5 | A5 | A5 | A5 | A5 | A5 | D5 | D5 | A5 | A5 | E | F#m G5
Outro: A5 | A5 | A5
End: A5`,
  },
  {
    title: "Backdoor Love Affair", artist: "ZZ Top", key: "A", numbersKey: "",
    tempo: 105, feel: "shuffle", backingUrl: "https://youtu.be/HzRHYiMZJ-c",
    chart: `Intro: A | A | A | A
Verse 1: A | D | A | A | A | D | A | A
Chorus 1: E | E | A | A
Verse 2: A | D | A | A | A | D | A | A
Chorus 2: E | E | A | A
Solo: D | D | A | A | D | D | E | E
Verse 3: A | D | A | A | A | D | A | A
Chorus 3: E | E | A
Stop: N.C.
Outro: A | A | A | A | A | A | A | A | A | A | A | A | A | A | A | A
End: A`,
  },
  {
    title: "Cheap Sunglasses", artist: "ZZ Top", key: "Gm", numbersKey: "G",
    tempo: 95, feel: "straight", backingUrl: "https://youtu.be/Q4mmRkZbMzk",
    chart: `Intro: Gm7 | Gm7 | Gm7 | Gm7
Verse 1: Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7
Stop: Gm7
Chorus 1: Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7
Verse 2: Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7
Stop: Gm7
Chorus 2: Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7
Interlude: F/G | E/G | F/G | E/G | F/G | E/G | F/G | E/G
Solo 1: Cm7 | Cm7 | Cm7 | Cm7 | Bb | Bb | Cm7 | Cm7 | Dm7 | D
Interlude: F/G | E/G | F/G | E/G | F/G | E/G | F/G | E/G
Solo 2: Cm7 | Cm7 | Cm7 | Cm7 | Bb | Bb | Cm7 | Cm7 | Dm7 | D
Chorus: Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7
Intro: Gm7 | Gm7 | Gm7 | Gm7
Verse 3: Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7
Stop: Gm7
Chorus 3: Gm7 C7 | Gm7 C7 | Gm7 C7 | Gm7 C7
Outro solo: Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7 | Gm7
End: Gm7`,
  },
];
