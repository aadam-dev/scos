import { Config } from "@remotion/cli/config";

// Frames are screenshots of text and UI captures; JPEG keeps renders fast.
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// H.264 plays everywhere, including /demo's <video> tag and WhatsApp.
Config.setCodec("h264");
