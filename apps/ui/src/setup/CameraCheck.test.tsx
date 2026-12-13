import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CameraCheck } from "./CameraCheck";
import { camera } from "../road/camera";
import { speakMimo } from "../components/mimo";

vi.mock("../road/camera", () => ({ camera: vi.fn() }));
vi.mock("../components/mimo", () => ({ speakMimo: vi.fn() }));

it("guides five gestures and saves independent camera and model rates", async () => {
  vi.useFakeTimers();
  const prior = window.jaitra;
  const tuning = vi.fn().mockResolvedValue({ check: null, events: [] });
  window.jaitra = { ...prior!, tuning };
  const stop = vi.fn();
  vi.mocked(camera).mockReturnValue(stop);
  const view = render(<CameraCheck id="test" />);
  try {
    await act(async () => {
      fireEvent.click(screen.getByText("Camera check (30 s)"));
    });
    const [, , sample, , frame] = vi.mocked(camera).mock.calls[0];
    const hand = (x: number, y: number) => Array.from({ length: 21 }, () => ({ x, y }));
    for (let i = 0; i < 600; i++) {
      const phase = Math.floor(i / 120);
      act(() => {
        const t = performance.now();
        frame!(i * 2, t);
        sample(
          {
            aspect: 1,
            faceDevice: "GPU",
            handBackend: "GPU",
            backend: "CPU",
            handsRan: i % 2 === 0,
            landmarkerRan: true,
            signs: [{ categoryName: ["Thumb_Up", "Open_Palm"][phase] ?? "None", score: 1 }],
            hands: phase === 2 ? [hand(0.2, 0.4), hand(0.8, i % 120 < 10 ? 0.4 : 0.8)] : [],
            scores: {
              mouthSmileLeft: Number(phase === 3),
              mouthSmileRight: Number(phase === 3),
              jawOpen: Number(phase === 4),
            },
          },
          t,
        );
        vi.advanceTimersByTime(50);
      });
    }
    expect(speakMimo).toHaveBeenCalledTimes(5);
    expect(stop).toHaveBeenCalled();
    expect(tuning).toHaveBeenCalledWith(
      "POST",
      expect.objectContaining({
        matched: 5,
        camera: 40,
        face: 20,
        hands: 10,
        landmarker: 20,
        status: "warn",
        landmarkerDevice: "CPU",
      }),
    );
  } finally {
    view.unmount();
    window.jaitra = prior;
    vi.useRealTimers();
  }
});
