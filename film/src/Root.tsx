import { Composition } from "remotion";
import { Pitch } from "./Pitch";
import { Walkthrough } from "./Walkthrough";
import { WorkflowFilm } from "./WorkflowFilm";
import { FPS, HEIGHT, PITCH_SCENES, WALKTHROUGH_SCENES, WIDTH, totalFrames } from "./script";
import { WORKFLOWS } from "./workflows";

export const RemotionRoot = () => (
  <>
    <Composition
      id="Pitch"
      component={Pitch}
      durationInFrames={totalFrames(PITCH_SCENES)}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
    <Composition
      id="Walkthrough"
      component={Walkthrough}
      durationInFrames={totalFrames(WALKTHROUGH_SCENES)}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
    {WORKFLOWS.map((film) => (
      <Composition
        key={film.id}
        id={film.id}
        component={WorkflowFilm}
        durationInFrames={totalFrames(film.scenes)}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ film }}
      />
    ))}
  </>
);
