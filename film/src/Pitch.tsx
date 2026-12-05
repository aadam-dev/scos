import { SceneFilm } from "./ui";
import { PITCH_SCENES } from "./script";

/** The ~75s pitch for IOU SC Officers and committee leads. See docs/film/pitch-brief.md. */
export const Pitch = () => <SceneFilm scenes={PITCH_SCENES} label="SCOS · Pitch" />;
