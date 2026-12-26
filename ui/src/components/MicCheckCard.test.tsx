import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { services } from "../store";
import type { MicCheckResponse } from "../types/models";
import MicCheckCard from "./MicCheckCard";

const idleResponse: MicCheckResponse = {
  phase: "idle",
  progress: 0,
  durationSec: 0,
  noiseFloorDb: -60,
  speechRmsDb: -24,
  speechPeakDb: -6,
  suggestedGateThresholdDb: -48,
  suggestedCompThresholdDb: -18,
  suggestedCompMakeupDb: 3,
  suggestedDenoiseStrength: 65,
  hasRecording: false,
};

describe("MicCheckCard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("records a sample, stops, and loops playback once recorded", async () => {
    let currentState: MicCheckResponse = { ...idleResponse };

    const spy = vi
      .spyOn(services.audio, "MicCheckControl")
      .mockImplementation(async ({ action }) => {
        if (action === "MIC_CHECK_RECORD") {
          currentState = {
            ...idleResponse,
            phase: "recording",
            progress: 0.4,
          };
          return currentState;
        }
        if (action === "MIC_CHECK_STOP") {
          currentState = {
            ...idleResponse,
            phase: "idle",
            hasRecording: true,
          };
          return currentState;
        }
        if (action === "MIC_CHECK_LOOP") {
          currentState = {
            ...idleResponse,
            phase: "looping",
            hasRecording: true,
          };
          return currentState;
        }
        return currentState;
      });

    render(<MicCheckCard isEngineRunning activeGraphId="Broadcast" />);

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_STATUS" });
    });

    expect(screen.getByTestId("mic-check-loop")).toBeDisabled();

    fireEvent.click(screen.getByTestId("mic-check-record"));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_RECORD" });
      expect(screen.getByTestId("mic-check-progress")).toBeInTheDocument();
      expect(screen.getByTestId("mic-check-stop")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("mic-check-stop"));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_STOP" });
      expect(screen.getByTestId("mic-check-loop")).not.toBeDisabled();
    });

    fireEvent.click(screen.getByTestId("mic-check-loop"));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_LOOP" });
      expect(screen.getByText("LOOPING")).toBeInTheDocument();
    });
  });

  it("keeps Loop Playback disabled until a recording exists", async () => {
    vi.spyOn(services.audio, "MicCheckControl").mockResolvedValue(idleResponse);

    render(<MicCheckCard isEngineRunning />);

    await waitFor(() => {
      expect(screen.getByTestId("mic-check-loop")).toBeDisabled();
    });
  });

  it("runs auto-calibration and invokes onApplyCalibration with measured metrics", async () => {
    const calibrated: MicCheckResponse = {
      phase: "calibrated",
      progress: 1,
      durationSec: 5,
      noiseFloorDb: -54.2,
      speechRmsDb: -19.8,
      speechPeakDb: -4.5,
      suggestedGateThresholdDb: -46,
      suggestedCompThresholdDb: -16,
      suggestedCompMakeupDb: 4,
      suggestedDenoiseStrength: 70,
      hasRecording: true,
    };

    let started = false;
    const spy = vi
      .spyOn(services.audio, "MicCheckControl")
      .mockImplementation(async ({ action }) => {
        if (action === "MIC_CHECK_CALIBRATE") {
          started = true;
          return { ...calibrated, phase: "calibrating", progress: 0.2 };
        }
        if (action === "MIC_CHECK_STATUS") {
          return started ? calibrated : idleResponse;
        }
        return idleResponse;
      });

    const onApplyCalibration = vi.fn();

    render(
      <MicCheckCard
        isEngineRunning
        onApplyCalibration={onApplyCalibration}
      />
    );

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_STATUS" });
    });

    fireEvent.click(screen.getByTestId("mic-check-calibrate"));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ action: "MIC_CHECK_CALIBRATE" });
      expect(screen.getByTestId("mic-check-results")).toBeInTheDocument();
    });

    expect(screen.getByText("-54.2 dB")).toBeInTheDocument();
    expect(screen.getByText("-19.8 dB")).toBeInTheDocument();
    expect(screen.getByText("-4.5 dB")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("mic-check-apply"));
    expect(onApplyCalibration).toHaveBeenCalledTimes(1);
    expect(onApplyCalibration).toHaveBeenCalledWith(calibrated);
  });
});
