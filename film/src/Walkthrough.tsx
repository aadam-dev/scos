import { SceneFilm } from "./ui";
import { WALKTHROUGH_SCENES } from "./script";

/** Public map → member → chair → officer → handover. */
export const Walkthrough = () => <SceneFilm scenes={WALKTHROUGH_SCENES} label="SCOS · Walkthrough" />;
