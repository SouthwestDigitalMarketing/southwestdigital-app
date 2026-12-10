import { parseChord } from "./chart";

/**
 * Guitar chord shapes for the song page (Tom, 2026-12-10: "see how to play this song").
 * Frets low E to high e; -1 = not played, 0 = open. Open shapes where the common one exists,
 * otherwise a movable barre shape (E-shape or A-shape, whichever sits lower on the neck).
 */
export type Shape = { frets: number[]; baseFret: number; barre: number | null };

const OPEN: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0], A: [-1, 0, 2, 2, 2, 0], G: [3, 2, 0, 0, 0, 3], E: [0, 2, 2, 1, 0, 0], D: [-1, -1, 0, 2, 3, 2],
  Am: [-1, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0], Dm: [-1, -1, 0, 2, 3, 1],
  C7: [-1, 3, 2, 3, 1, 0], A7: [-1, 0, 2, 0, 2, 0], G7: [3, 2, 0, 0, 0, 1], E7: [0, 2, 0, 1, 0, 0], D7: [-1, -1, 0, 2, 1, 2], B7: [-1, 2, 1, 2, 0, 2],
  Am7: [-1, 0, 2, 0, 1, 0], Em7: [0, 2, 0, 0, 0, 0], Dm7: [-1, -1, 0, 2, 1, 1],
  Cmaj7: [-1, 3, 2, 0, 0, 0], Amaj7: [-1, 0, 2, 1, 2, 0], Gmaj7: [3, 2, 0, 0, 0, 2], Dmaj7: [-1, -1, 0, 2, 2, 2], Fmaj7: [-1, -1, 3, 2, 1, 0],
  Asus4: [-1, 0, 2, 2, 3, 0], Dsus4: [-1, -1, 0, 2, 3, 3], Esus4: [0, 2, 2, 2, 0, 0], Asus2: [-1, 0, 2, 2, 0, 0], Dsus2: [-1, -1, 0, 2, 3, 0],
  E5: [0, 2, 2, -1, -1, -1], A5: [-1, 0, 2, 2, -1, -1], D5: [-1, -1, 0, 2, 3, -1],
  Cadd9: [-1, 3, 2, 0, 3, 0], A6: [-1, 0, 2, 2, 2, 2], E9: [0, 2, 0, 1, 0, 2],
};

// Movable shapes as offsets from the root fret on the 6th (E-shape) or 5th (A-shape) string.
const E_SHAPE: Record<string, number[]> = {
  "0,4,7": [0, 2, 2, 1, 0, 0], "0,3,7": [0, 2, 2, 0, 0, 0], "0,4,7,10": [0, 2, 0, 1, 0, 0], "0,3,7,10": [0, 2, 0, 0, 0, 0],
  "0,4,7,11": [0, -9, 1, 1, 0, -9], "0,7": [0, 2, 2, -9, -9, -9], "0,5,7": [0, 2, 2, 2, 0, 0], "0,4,7,9": [0, -9, 2, 1, 2, -9],
  "0,4,7,10,14": [0, -9, 0, 1, 0, 2], "0,3,6": [0, 1, 2, 0, -9, -9],
};
const A_SHAPE: Record<string, number[]> = {
  "0,4,7": [-9, 0, 2, 2, 2, 0], "0,3,7": [-9, 0, 2, 2, 1, 0], "0,4,7,10": [-9, 0, 2, 0, 2, 0], "0,3,7,10": [-9, 0, 2, 0, 1, 0],
  "0,4,7,11": [-9, 0, 2, 1, 2, 0], "0,7": [-9, 0, 2, 2, -9, -9], "0,5,7": [-9, 0, 2, 2, 3, 0], "0,2,7": [-9, 0, 2, 2, 0, 0],
  "0,4,7,9": [-9, 0, 2, 2, 2, 2], "0,4,7,14": [-9, 0, 2, 2, 0, 0], "0,4,7,10,14": [-9, 0, -1, 0, 0, 0], "0,3,6": [-9, 0, 1, 2, 1, -9],
};

function movable(rootFret: number, offsets: number[]): number[] {
  return offsets.map((o) => (o === -9 ? -1 : rootFret + o));
}

export function chordShape(chord: string): Shape | null {
  const [main] = chord.split("/");
  if (OPEN[main]) return { frets: OPEN[main], baseFret: 1, barre: null };
  const parsed = parseChord(main);
  if (!parsed) return null;
  const key = parsed.intervals.join(",");
  const eFret = (parsed.root - 4 + 12) % 12 || 12; // root on the low E string
  const aFret = (parsed.root - 9 + 12) % 12 || 12; // root on the A string
  const options = [
    E_SHAPE[key] ? { frets: movable(eFret, E_SHAPE[key]), root: eFret } : null,
    A_SHAPE[key] ? { frets: movable(aFret, A_SHAPE[key]), root: aFret } : null,
  ].filter((o): o is { frets: number[]; root: number } => o !== null);
  if (!options.length) return null;
  const best = options.sort((a, b) => a.root - b.root)[0];
  const played = best.frets.filter((f) => f > 0);
  const low = Math.min(...played);
  return { frets: best.frets, baseFret: low, barre: best.root };
}
