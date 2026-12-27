import { Replayer } from "@rrweb/replay";
import type { BrowserCaptureReplayOptions } from "../browser-capture/replay";

export const createStudioReplayer: BrowserCaptureReplayOptions["createReplayer"] = (events, options) =>
  new Replayer(events as ConstructorParameters<typeof Replayer>[0], options as ConstructorParameters<typeof Replayer>[1]);
