import { ThemeProvider } from "@mui/material/styles";
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import configureTheme from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import UpdateSplash from "./UpdateSplash";

describe("UpdateSplash", () => {
  it("renders initial loading state and subscribes to updater status updates", async () => {
    const captured: { listener: ((status: UpdateStatus) => void) | null } = {
      listener: null,
    };
    const unsubscribe = vi.fn();

    window.ducksApi = {
      platform: { getPlatform: () => "win32" },
      window: {
        close: vi.fn(),
        minimize: vi.fn(),
        maximize: vi.fn(async () => ({ state: "maximized" as const })),
        getPosition: vi.fn(() => [0, 0] as [number, number]),
        onMaximized: vi.fn(() => () => {}),
        onRestored: vi.fn(() => () => {}),
      },
      audio: {
        initialize: vi.fn(async () => ({ ok: true })),
        call: vi.fn(async () => ({ error: null, response: null })),
        startStream: vi.fn(() => () => {}),
      },
      process: {
        start: vi.fn(),
        kill: vi.fn(),
        isRunning: vi.fn(() => false),
        onStdout: vi.fn(() => () => {}),
        onStderr: vi.fn(() => () => {}),
        onExit: vi.fn(() => () => {}),
      },
      keybinding: {
        register: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        onEvent: vi.fn(() => () => {}),
      },
      updater: {
        getVersion: vi.fn(async () => "0.1.0"),
        getStatus: vi.fn(async () => ({
          phase: "checking" as const,
          currentVersion: "0.1.0",
          message: "Checking for updates...",
        })),
        check: vi.fn(async () => ({ updateAvailable: false })),
        download: vi.fn(async () => ({
          phase: "ready" as const,
          currentVersion: "0.1.0",
          message: "Ready",
        })),
        apply: vi.fn(async () => {}),
        install: vi.fn(async () => {}),
        previewSplash: vi.fn(async () => {}),
        onStatus: vi.fn((cb) => {
          captured.listener = cb;
          return unsubscribe;
        }),
        onProgress: vi.fn(() => () => {}),
      },
    };

    const { unmount } = render(
      <ThemeProvider theme={configureTheme()}>
        <UpdateSplash />
      </ThemeProvider>
    );

    expect(screen.getByTestId("update-splash")).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("ducks-splash-mode");
    expect(document.body).toHaveClass("ducks-splash-mode");
    expect(await screen.findByText("Checking for updates...")).toBeInTheDocument();
    expect(screen.getByTestId("splash-progress-indeterminate")).toBeInTheDocument();

    act(() => {
      captured.listener?.({
        phase: "downloading",
        currentVersion: "0.1.0",
        targetVersion: "0.2.0",
        progress: 64,
        message: "Downloading Ducks v0.2.0...",
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Downloading Ducks v0.2.0...")).toBeInTheDocument();
      expect(screen.getByTestId("splash-progress-percent")).toHaveTextContent("64%");
      expect(screen.getByTestId("ducks-animated-logo")).toHaveAttribute("data-mode", "determinate");
    });

    unmount();
    expect(document.documentElement).not.toHaveClass("ducks-splash-mode");
    expect(document.body).not.toHaveClass("ducks-splash-mode");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
