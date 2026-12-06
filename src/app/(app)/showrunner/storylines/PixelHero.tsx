/**
 * The hero in the middle of the journey wheel (Tom, 2026-12-06): a 16-bit style pixel warrior, sword raised. Drawn as a
 * grid of squares so it stays crisp at any size.
 */
const ART = [
  "............W...",
  "............W...",
  "............W...",
  "............W...",
  "............W...",
  "...........GGG..",
  "....HHHH....S...",
  "...HHHHHH...S...",
  "...HSSSSH..SS...",
  "...SKSSKS.SS....",
  "...SSSSSSSS.....",
  "..RRBBBBBB......",
  ".RRBBBBBBB......",
  ".RSBBGGBBB......",
  ".R.BBBBBBB......",
  ".R..LLLLL.......",
  "....LL.LL.......",
  "....LL.LL.......",
  "...OOO.OOO......",
];

const COLOR: Record<string, string> = {
  W: "#e2e8f0", // blade
  G: "#f59e0b", // hilt
  H: "#94a3b8", // helmet
  S: "#f2c29b", // skin
  K: "#0f172a", // eyes
  R: "#dc2626", // cape
  B: "#2563eb", // tunic
  L: "#78350f", // legs
  O: "#3f2a14", // boots
};

export function PixelHero({ className }: { className?: string }) {
  const width = ART[0].length;
  return (
    <svg viewBox={`0 0 ${width} ${ART.length}`} className={className} shapeRendering="crispEdges" role="img" aria-label="The hero, sword raised">
      {ART.flatMap((row, y) =>
        [...row].map((cell, x) => (COLOR[cell] ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={COLOR[cell]} /> : null)),
      )}
    </svg>
  );
}
