import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import rootReducer from "../reducers";
import configureServices from "../services/configureServices";
import configureTheme from "../theme";
import OnboardingWizard from "./OnboardingWizard";

function renderWizard(
  onClose = vi.fn(),
  preloadedState?: Partial<ReturnType<typeof rootReducer>>
) {
  const customServices = configureServices({
    auth: { endpoint: "http://127.0.0.1:8081", token: "" },
    graph: { endpoint: "http://127.0.0.1:8081", token: "" },
    keybindings: {},
  });

  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) =>
      g({
        serializableCheck: false,
        thunk: { extraArgument: { services: customServices } },
      }),
    preloadedState: preloadedState as never,
  });

  render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <OnboardingWizard open onClose={onClose} />
      </ThemeProvider>
    </Provider>
  );

  return { store, onClose };
}

describe("OnboardingWizard", () => {
  it("supports Voicemeeter quick-pick, preset selection, and finishing", () => {
    const { store, onClose } = renderWizard(vi.fn(), {
      ducks: {
        isStarted: true,
        isRunning: false,
        audioDevices: [
          {
            type: "ASIO",
            name: "Voicemeeter Potato Insert Virtual ASIO",
            io: "INPUT",
            bufferSize: 512,
            sampleRate: 48000,
          },
        ],
        currentAudioDevice: {
          type: "",
          name: "",
          bufferSize: 0,
          sampleRate: 0,
        },
        debug: false,
      },
    });

    // Step 1: Voicemeeter quick-pick
    const vmBtn = screen.getByTestId("wizard-use-voicemeeter");
    fireEvent.click(vmBtn);
    expect(store.getState().ducks.currentAudioDevice.name).toBe(
      "Voicemeeter Potato Insert Virtual ASIO"
    );
    expect(store.getState().ducks.currentAudioDevice.type).toBe("ASIO");

    // Step 2: Voice preset selection
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Pick Your Voice Sound")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wizard-preset-clean-calls"));

    // Step 3: Review & Finish
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Ready to Go Live")).toBeInTheDocument();
    expect(screen.getByText("Clean Calls & Discord")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("wizard-finish-button"));
    expect(store.getState().settings.ducks.onboardingCompleted).toBe(true);
    expect(
      store.getState().dashboard.graphs.some(
        (g) => g.id === "Clean Calls & Discord"
      )
    ).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("marks onboarding completed and closes when skipped", () => {
    const { store, onClose } = renderWizard();

    fireEvent.click(screen.getByTestId("wizard-skip-button"));
    expect(store.getState().settings.ducks.onboardingCompleted).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
