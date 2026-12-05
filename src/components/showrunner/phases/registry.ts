import type { PhaseId } from "@/lib/showrunner/phases";
import type { PhaseComponent } from "./types";
import { MapPhase } from "./MapPhase";
import { IdeasPhase } from "./IdeasPhase";
import { IdeaPhase } from "./IdeaPhase";
import { HookPhase } from "./HookPhase";
import { ScriptPhase } from "./ScriptPhase";
import { BeatsPhase } from "./BeatsPhase";
import { BrollPhase } from "./BrollPhase";
import { ScreensPhase } from "./ScreensPhase";
import { GraphicsPhase } from "./GraphicsPhase";
import { AnimationsPhase } from "./AnimationsPhase";
import { BuildPhase } from "./BuildPhase";
import { ReviewPhase } from "./ReviewPhase";
import { PublishPhase } from "./PublishPhase";
import { ResultsPhase } from "./ResultsPhase";

/** Which component draws each phase. Builders replace the component bodies, not this map. */
export const PHASE_COMPONENTS: Record<PhaseId, PhaseComponent> = {
  map: MapPhase,
  ideas: IdeasPhase,
  idea: IdeaPhase,
  hook: HookPhase,
  script: ScriptPhase,
  beats: BeatsPhase,
  broll: BrollPhase,
  screens: ScreensPhase,
  graphics: GraphicsPhase,
  animations: AnimationsPhase,
  build: BuildPhase,
  review: ReviewPhase,
  publish: PublishPhase,
  results: ResultsPhase,
};
