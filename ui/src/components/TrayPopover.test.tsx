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
        }),
        syncState: vi.fn(),
        toggleEngine,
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
});
