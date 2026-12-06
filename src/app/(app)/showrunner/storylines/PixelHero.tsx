/**
 * The hero in the middle of the journey wheel (Tom, 2026-12-06): a 16-bit style pixel warrior, sword raised. Drawn as a
 * grid of squares so it stays crisp at any size.
 */
const ART = [
  "............WE..",
  "............WE..",
  "............WE..",
  "............WE..",
  "............WE..",
  ".....PP....GGG..",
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

// The Real Estate Bookkeeper's brand colors (SWapp brand theme, Tom 2026-12-06): navy #01042B, red #D70407,
// near-black #17202A, light gray #EDEDED.
const COLOR: Record<string, string> = {
  W: "#ededed", // blade
  E: "#17202a", // blade edge, so the blade shows on white
  G: "#d70407", // hilt and belt
  P: "#d70407", // plume
  H: "#17202a", // helmet
  S: "#f2c29b", // skin
  K: "#01042b", // eyes
  R: "#d70407", // cape
  B: "#01042b", // tunic
  L: "#17202a", // legs
  O: "#01042b", // boots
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
