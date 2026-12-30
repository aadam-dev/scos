import { Composition } from "remotion";
import { Film } from "./film";
import { FPS, TOTAL } from "./plan";

export const Root = () => <Composition id="Overview" component={Film} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ nasheed: false }} />;
