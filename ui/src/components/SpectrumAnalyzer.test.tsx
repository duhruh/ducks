import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import { setDeveloperMode } from "../reducers/settings";
import type AudioService from "../services/AudioService";
import SpectrumAnalyzer, {
  levelToDbString,
  resampleToLogBands,
  SPECTRUM_MIN_DB,
} from "./SpectrumAnalyzer";

const mockAudio = {
  registerStreamCallbacks: vi.fn(),
  SpectrumAnalyser: vi.fn(),
  SpectrumAnalyserStop: vi.fn(),
} as unknown as AudioService;

describe("SpectrumAnalyzer helpers", () => {
  it("formats normalized levels linearly against the dB floor", () => {
    expect(SPECTRUM_MIN_DB).toBe(-72);
    expect(levelToDbString(0)).toBe("-inf dB");
    expect(levelToDbString(0.004)).toBe("-inf dB");
    expect(levelToDbString(0.5)).toBe("-36.0 dB");
    expect(levelToDbString(1)).toBe("0.0 dB");
    expect(levelToDbString(1.2)).toBe("0.0 dB");
  });

  it("maps a 1 kHz linear FFT spike into the 1k log band", () => {
    const sampleRate = 48000;
    const fftBins = 1024;
    const raw = new Array<number>(fftBins).fill(0);
    // For fftSize = 2048 at 48 kHz, bin = 1000 * 2048 / 48000 ~= 42.67 -> bin 43
    raw[43] = 1.0;

    const bands = resampleToLogBands(raw, 32, sampleRate);
    expect(bands).toHaveLength(32);

    let maxBand = -1;
    let maxValue = 0;
    bands.forEach((value, idx) => {
      if (value > maxValue) {
        maxValue = value;
        maxBand = idx;
      }
    });

    // 1k tick on 32 log-spaced bands spanning 63 Hz..18 kHz is band index 15
    expect(Math.abs(maxBand - 15)).toBeLessThanOrEqual(1);
    expect(maxValue).toBeGreaterThan(0.5);
    expect(bands[0]).toBe(0);
    expect(bands[27]).toBe(0);
  });

  it("ignores DC bin 0", () => {
    const raw = new Array<number>(1024).fill(0);
    raw[0] = 1.0;
    const bands = resampleToLogBands(raw, 32, 48000);
    expect(Math.max(...bands)).toBe(0);
  });
});

describe("SpectrumAnalyzer developerMode gating", () => {
  it("renders safely without a Redux Provider and hides Demo Signal by default", () => {
    render(<SpectrumAnalyzer audio={mockAudio} isRunning={false} />);
    expect(screen.getByTestId("spectrum")).toBeInTheDocument();
    expect(
      screen.queryByTestId("spectrum-demo-signal-toggle")
    ).not.toBeInTheDocument();
  });

  it("shows Demo Signal only when developerMode is true and disables demo when turned off", () => {
    const store = configureStore({ reducer: rootReducer });
    render(
      <Provider store={store}>
        <SpectrumAnalyzer audio={mockAudio} isRunning={false} />
      </Provider>
    );

    expect(
      screen.queryByTestId("spectrum-demo-signal-toggle")
    ).not.toBeInTheDocument();
    expect(screen.getByText("IDLE")).toBeInTheDocument();

    act(() => {
      store.dispatch(setDeveloperMode(true));
    });
    const demoToggle = screen.getByTestId("spectrum-demo-signal-toggle");
    expect(demoToggle).toBeInTheDocument();
    fireEvent.click(demoToggle);
    expect(screen.getByText("DEMO")).toBeInTheDocument();

    act(() => {
      store.dispatch(setDeveloperMode(false));
    });
    expect(
      screen.queryByTestId("spectrum-demo-signal-toggle")
    ).not.toBeInTheDocument();
    expect(screen.getByText("IDLE")).toBeInTheDocument();
  });
});
