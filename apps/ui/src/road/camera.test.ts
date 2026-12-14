import { expect, it, vi } from "vitest";
import { camera } from "./camera";
import { GestureLog } from "./gestureLog";

it("retries a refused HD request on the same camera at VGA", async () => {
  const getUserMedia = vi.fn().mockRejectedValue(new DOMException("size", "OverconstrainedError"));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const stop = camera("desk", false, vi.fn(), vi.fn());
  try {
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(getUserMedia.mock.calls.map(([arg]) => arg.video)).toEqual(
      [[1280, 720], [640, 480]].map(([width, height]) => ({
        width: { exact: width }, height: { exact: height }, frameRate: 30, deviceId: { exact: "desk" },
      })),
    );
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});

it("keeps fired actions and hand measurements across dropouts for one second", () => {
  const prior = window.jaitra;
  const diagnostic = vi.fn();
  window.jaitra = { ...prior!, diagnostic };
  try {
    const log = new GestureLog();
    const s = { width: 1280, aspect: 16/9, scores: {}, handMs: 5 };
    const hand = Array.from({length: 21}, (_, i) => ({x: 0, y: i === 9 ? 0.1 : 0}));
    log.sample("road", {...s, hands: [hand], signs: [{categoryName:"Thumb_Up", score:0.31}]}, 0);
    log.fired("go");
    for (let t = 50; t < 1000; t += 50) log.sample("road", s, t);
    expect(diagnostic).not.toHaveBeenCalled();
    log.sample("road", s, 1000);
    expect(diagnostic).toHaveBeenCalledWith("gestures", expect.objectContaining({
      game:"road", width:1280, height:720, handPx:72, hands:1, sign:"Thumb_Up", score:0.31,
      go:true, stop:false, fps:20, handMs:5,
    }));
    log.sample("road", s, 2000);
    expect(diagnostic.mock.calls[1][1]).toMatchObject({go:false, hands:0});
  } finally {
    window.jaitra = prior;
  }
});
