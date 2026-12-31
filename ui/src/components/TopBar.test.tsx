import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MidiProvider } from "../contexts/MidiContext";
import rootReducer from "../reducers";
import { toggleDucksIsRunning } from "../reducers/ducks";
import { upsertHotkeyMapping } from "../reducers/midi";
import { setDeveloperMode } from "../reducers/settings";
import configureTheme from "../theme";
import MidiPanel from "./MidiPanel";
import TopBar from "./TopBar";

function renderTopBarWithPanel() {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) => g({ serializableCheck: false }),
  });

  const view = render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <MidiProvider>
          <TopBar />
          <MidiPanel />
        </MidiProvider>
      </ThemeProvider>
    </Provider>
  );

  return { store, ...view };
}

describe("TopBar Easter Egg, dual Controls pill, and MidiPanel cleanup", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("toggles developerMode after 10 clicks on the Duck logo within 4s and resets after inactivity", () => {
    vi.useFakeTimers();
    const { store } = renderTopBarWithPanel();
    const duckLogo = screen.getByTestId("topbar-duck-logo");

    expect(store.getState().settings.ducks.developerMode).toBe(false);

    // 5 clicks, then wait >4s -> counter resets
    for (let i = 0; i < 5; i++) {
      fireEvent.click(duckLogo);
    }
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    for (let i = 0; i < 9; i++) {
      fireEvent.click(duckLogo);
    }
    expect(store.getState().settings.ducks.developerMode).toBe(false);

    // 10th click enables Developer Mode and shows toast
    fireEvent.click(duckLogo);
    expect(store.getState().settings.ducks.developerMode).toBe(true);
    expect(screen.getByTestId("developer-mode-toast")).toHaveTextContent(
      "Developer Mode enabled"
    );

    // 10 more clicks disables Developer Mode
    for (let i = 0; i < 10; i++) {
      fireEvent.click(duckLogo);
    }
    expect(store.getState().settings.ducks.developerMode).toBe(false);
    expect(screen.getByTestId("developer-mode-toast")).toHaveTextContent(
      "Developer Mode disabled"
    );
  });

  it("splits Controls into a power LED toggle and a consistent Controls button, with MidiPanel using X close and auto-save caption", () => {
    const { store } = renderTopBarWithPanel();

    const powerBtn = screen.getByTestId("topbar-midi-power");
    const toggleBtn = screen.getByTestId("topbar-midi-toggle");

    expect(store.getState().midi.enabled).toBe(true);
    expect(toggleBtn).toHaveTextContent("Controls");
    expect(screen.queryByTestId("global-midi-panel")).not.toBeInTheDocument();

    // Clicking power LED toggles midi.enabled without opening the panel
    fireEvent.click(powerBtn);
    expect(store.getState().midi.enabled).toBe(false);
    expect(screen.queryByTestId("global-midi-panel")).not.toBeInTheDocument();

    fireEvent.click(powerBtn);
    expect(store.getState().midi.enabled).toBe(true);

    // Add a binding so counter shows "Controls · 1"
    act(() => {
      store.dispatch(
        upsertHotkeyMapping({
          id: "voice:mute",
          binding: { name: "Mute", sequence: "F9", events: [] },
          target: { kind: "voice.mute", label: "Home · Mute Voice" },
          triggerMode: "toggle",
          invert: false,
          enabled: true,
        })
      );
    });
    expect(toggleBtn).toHaveTextContent("Controls · 1");

    // Opening panel keeps label consistent (never "Done Controls")
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("global-midi-panel")).toBeInTheDocument();
    expect(toggleBtn).toHaveTextContent("Controls · 1");
    expect(toggleBtn).not.toHaveTextContent("Done Controls");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");

    // MidiPanel has no Done button, shows auto-save caption, and closes via X
    expect(screen.queryByTestId("midi-panel-done")).not.toBeInTheDocument();
    expect(screen.getByText("Changes save automatically")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("midi-panel-close"));
    expect(screen.queryByTestId("global-midi-panel")).not.toBeInTheDocument();
  });

  it("glows the top-left duck logo neon blue when developerMode is enabled and reverts when disabled", () => {
    const { store } = renderTopBarWithPanel();
    const duckWrapper = screen.getByTestId("topbar-duck-logo");
    const duckSvg = screen.getByTestId("topbar-duck-svg");

    // Default: stopped, developerMode off
    expect(duckSvg).toHaveAttribute("data-developer-mode", "false");
    expect(duckWrapper).toHaveAttribute("title", "Engine Stopped");
    expect(window.getComputedStyle(duckSvg).filter).toBe("none");

    // Running, developerMode off -> yellow glow
    act(() => {
      store.dispatch(toggleDucksIsRunning(true));
    });
    expect(duckSvg).toHaveAttribute("data-developer-mode", "false");
    expect(duckWrapper).toHaveAttribute("title", "Engine Running");
    expect(window.getComputedStyle(duckSvg).filter).toContain("255, 212, 59");

    // Running, developerMode on -> neon blue glow
    act(() => {
      store.dispatch(setDeveloperMode(true));
    });
    expect(duckSvg).toHaveAttribute("data-developer-mode", "true");
    expect(duckWrapper).toHaveAttribute(
      "title",
      "Engine Running · Developer Mode"
    );
    expect(window.getComputedStyle(duckSvg).filter).toContain("0, 229, 255");

    // Stopped, developerMode on -> neon sky blue glow
    act(() => {
      store.dispatch(toggleDucksIsRunning(false));
    });
    expect(duckSvg).toHaveAttribute("data-developer-mode", "true");
    expect(duckWrapper).toHaveAttribute(
      "title",
      "Engine Stopped · Developer Mode"
    );
    expect(window.getComputedStyle(duckSvg).filter).toContain("56, 189, 248");

    // Disabled again while stopped -> no glow
    act(() => {
      store.dispatch(setDeveloperMode(false));
    });
    expect(duckSvg).toHaveAttribute("data-developer-mode", "false");
    expect(duckWrapper).toHaveAttribute("title", "Engine Stopped");
    expect(window.getComputedStyle(duckSvg).filter).toBe("none");

    // Running again, developerMode off -> reverts to yellow glow
    act(() => {
      store.dispatch(toggleDucksIsRunning(true));
    });
    expect(window.getComputedStyle(duckSvg).filter).toContain("255, 212, 59");
  });
});
