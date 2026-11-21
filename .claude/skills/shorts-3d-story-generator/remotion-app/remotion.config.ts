import {Config} from '@remotion/cli/config';

// ANGLE is the stable WebGL backend for headless Chrome renders of Three.js scenes.
Config.setChromiumOpenGlRenderer('angle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setOverwriteOutput(true);
Config.setCodec('h264');
Config.setPixelFormat('yuv420p');
// JPEG frames are full-range; bt709 makes Remotion convert to limited range + tag BT.709
// (otherwise the output is yuvj420p, which some players/platforms mis-render).
Config.setColorSpace('bt709');
Config.setDelayRenderTimeoutInMilliseconds(120000);
