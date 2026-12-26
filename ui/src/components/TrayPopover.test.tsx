import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DucksApi, TrayEngineState } from "../types/ducksApi";
import TrayPopover from "./TrayPopover";

describe("TrayPopover", () => {
  const originalDucksApi = window.ducksApi;

  afterEach(() => {
    window.ducksApi = originalDucksApi;
    document.documentElement.classList.remove("ducks-splash-mode");
    document.body.classList.remove("ducks-splash-mode");
  });

  it("renders status transitions and triggers tray actions", async () => {
    let stateListener: ((state: TrayEngineState) => void) | null = null;
    const toggleEngine = vi.fn();
    const toggleMute = vi.fn();
    const toggleBypass = vi.fn();
    const selectPreset = vi.fn();
    const openMainWindow = vi.fn();
    const quitApp = vi.fn();
    const hidePopover = vi.fn();

    window.ducksApi = {
      tray: {
        getState: vi.fn().mockResolvedValue({
          isStarted: false,
          isRunning: false,
          deviceName: "",
          sampleRate: 0,
          activeGraphId: "",
          isMuted: false,
          isFxBypassed: false,
          peakDb: -60,
          presets: [],
        }),
        syncState: vi.fn(),
        toggleEngine,
        toggleMute,
        toggleBypass,
        selectPreset,
        openMainWindow,
        quitApp,
        hidePopover,
        onStateChange: vi.fn((cb: (state: TrayEngineState) => void) => {
          stateListener = cb;
          return () => {
            stateListener = null;
          };
        }),
        onToggleEngineRequest: vi.fn(() => () => {}),
      },
    } as unknown as DucksApi;

    render(<TrayPopover />);

    expect(screen.getByText("STANDBY")).toBeInTheDocument();
    expect(screen.getByText("Engine Off")).toBeInTheDocument();
    expect(screen.getByTestId("ducks-animated-logo")).toHaveAttribute(
      "data-mode",
      "idle"
    );

    await waitFor(() => {
      expect(stateListener).not.toBeNull();
    });

    act(() => {
      stateListener?.({
        isStarted: true,
        isRunning: false,
        deviceName: "",
        sampleRate: 0,
        activeGraphId: "",
      });
    });

    expect(screen.getByText("STARTING")).toBeInTheDocument();
    expect(screen.getByText("Starting Engine...")).toBeInTheDocument();
    expect(screen.getByTestId("ducks-animated-logo")).toHaveAttribute(
      "data-mode",
      "indeterminate"
    );

    act(() => {
      stateListener?.({
        isStarted: true,
        isRunning: true,
        deviceName: "Voicemeeter Potato Insert",
        sampleRate: 44100,
        activeGraphId: "",
      });
    });

    expect(screen.getByText("LIVE")).toBeInTheDocument();
    expect(screen.getByText("Engine Live")).toBeInTheDocument();
    expect(
      screen.getByText("Voicemeeter Potato Insert · 44.1 kHz")
    ).toBeInTheDocument();
    expect(screen.getByTestId("ducks-animated-logo")).toHaveAttribute(
      "data-mode",
      "ready"
    );

    fireEvent.click(screen.getByTestId("tray-power-button"));
    expect(toggleEngine).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("tray-open-button"));
    expect(openMainWindow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("tray-quit-button"));
    expect(quitApp).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(hidePopover).toHaveBeenCalledTimes(1);
  });

  it("supports mute, bypass, peak meter, and preset switcher controls", async () => {
    let stateListener: ((state: TrayEngineState) => void) | null = null;
    const toggleMute = vi.fn();
    const toggleBypass = vi.fn();
    const selectPreset = vi.fn();

    window.ducksApi = {
      tray: {
        getState: vi.fn().mockResolvedValue({
          isStarted: true,
          isRunning: true,
          deviceName: "Mic",
          sampleRate: 48000,
          activeGraphId: "broadcast",
          isMuted: false,
          isFxBypassed: false,
          peakDb: -12,
          presets: [
            { id: "broadcast", name: "Broadcast" },
            { id: "clean", name: "Clean Calls" },
          ],
        }),
        syncState: vi.fn(),
        toggleEngine: vi.fn(),
        toggleMute,
        toggleBypass,
        selectPreset,
        openMainWindow: vi.fn(),
        quitApp: vi.fn(),
        hidePopover: vi.fn(),
        onStateChange: vi.fn((cb: (state: TrayEngineState) => void) => {
          stateListener = cb;
          return () => {
            stateListener = null;
          };
        }),
        onToggleEngineRequest: vi.fn(() => () => {}),
      },
    } as unknown as DucksApi;

    render(<TrayPopover />);

    await waitFor(() => {
      expect(screen.getByTestId("tray-preset-broadcast")).toBeInTheDocument();
    });

    expect(screen.getByTestId("tray-peak-meter")).toBeInTheDocument();
    expect(screen.getByTestId("tray-peak-meter-fill")).toHaveStyle({
      width: "80%",
    });

    fireEvent.click(screen.getByTestId("tray-mute-button"));
    expect(toggleMute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("tray-bypass-button"));
    expect(toggleBypass).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId("tray-preset-broadcast")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("tray-preset-clean")).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    fireEvent.click(screen.getByTestId("tray-preset-clean"));
    expect(selectPreset).toHaveBeenCalledWith("clean");

    act(() => {
      stateListener?.({
        isStarted: true,
        isRunning: true,
        deviceName: "Mic",
        sampleRate: 48000,
        activeGraphId: "clean",
        isMuted: true,
        isFxBypassed: true,
        peakDb: -6,
        presets: [
          { id: "broadcast", name: "Broadcast" },
          { id: "clean", name: "Clean Calls" },
        ],
      });
    });

    expect(screen.getByTestId("tray-mute-button")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("tray-bypass-button")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("tray-peak-meter-fill")).toHaveStyle({
      width: "0%",
    });
  });
});
