import { SceneFilm } from "./ui";
import type { WorkflowFilm as WorkflowFilmData } from "./workflows";

export type WorkflowFilmProps = { film: WorkflowFilmData };

/** Generic renderer for F1..F8: one composition per workflow, data from workflows.ts. */
export const WorkflowFilm = ({ film }: WorkflowFilmProps) => (
  <SceneFilm scenes={film.scenes} label={`${film.id} · ${film.who} · ${film.title}`} />
);
