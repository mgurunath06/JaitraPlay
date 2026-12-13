import { expect, it, vi } from "vitest";
import { assess } from "../setup/CameraCheck";
import { PlayLog } from "./tuning";

it("grades actual throughput and gesture feedback, including missing samples", () => {
  const report = {
    camera: 30,
    face: 22,
    hands: 21,
    landmarker: 20,
    faceDevice: "GPU",
    handsDevice: "GPU",
    landmarkerDevice: "CPU",
    p50: null,
    p95: null,
    matched: 5,
    status: "",
  };
  expect(assess(report, [113, 44, 72, 84, 57])).toMatchObject({ status: "pass", p50: 72, p95: 113 });
  expect(assess({ ...report, hands: 7 }, [35])).toMatchObject({ status: "warn" });
  expect(assess({ ...report, matched: 0 }, [])).toMatchObject({ status: "fail", p50: null });
});

it("sends one numeric event per hold, including suppressed actions, without points", () => {
  const prior = window.jaitra;
  const tuning = vi.fn().mockResolvedValue(null);
  window.jaitra = { ...prior!, tuning };
  try {
    const stats = new PlayLog("road");
    const sample = {
      width: 640,
      aspect: 4 / 3,
      scores: { jawOpen: 0.7 },
      signs: [{ categoryName: "Thumb_Up", score: 0.83 }],
      hands: [Array.from({ length: 21 }, (_, i) => ({ x: 0, y: i === 9 ? 0.1 : 0, visibility: 0.95 }))],
    };
    stats.update(sample, 100, { thumb: true }, []);
    stats.update(sample, 230, { thumb: true }, []);
    stats.update(sample, 300, { mouth: true }, ["mouth"]);
    stats.close();
    expect(tuning).toHaveBeenCalledTimes(2);
    expect(tuning.mock.calls[0][1]).toEqual({
      game: "road",
      gesture: "thumb",
      outcome: "action",
      hold: 130,
      confidence: 0.83,
      visibility: 0.95,
      handPx: 48,
      jaw: 0.7,
    });
    expect(tuning.mock.calls[1][1]).toMatchObject({ gesture: "mouth", outcome: "false" });
  } finally {
    window.jaitra = prior;
  }
});
