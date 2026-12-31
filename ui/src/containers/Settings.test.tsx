import { ThemeProvider } from "@mui/material/styles";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MidiProvider } from "../contexts/MidiContext";
import rootReducer from "../reducers";
import { setDeveloperMode } from "../reducers/settings";
import configureTheme from "../theme";
import Settings, { type SettingsProps } from "./Settings";

function renderSettings(
  initialPath = "/settings/updates",
  props: SettingsProps = {},
  developerMode = false
) {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (g) => g({ serializableCheck: false }),
  });
  if (developerMode) {
    store.dispatch(setDeveloperMode(true));
  }

  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <ThemeProvider theme={configureTheme()}>
          <MidiProvider>
            <Routes>
              <Route path="/settings/*" element={<Settings {...props} />} />
            </Routes>
          </MidiProvider>
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

  return { store, ...view };
}

describe("Settings Updates & About (Developer Mode & Release Notes)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hides Developer tab and redirects /settings/developer and /settings/network when developerMode is false", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: "v0.8.0",
        name: "v0.8.0",
        html_url: "https://github.com/duhruh/ducks/releases/tag/v0.8.0",
        body: "# Ducks v0.8.0\n### Highlights\n- Added **Secret Dev Mode** and `Release Notes` panel.",
      }),
    } as Response);

    const { unmount } = renderSettings("/settings/updates", {
      updateStatus: {
        phase: "idle",
        currentVersion: "0.8.0",
        message: "Up to date",
      },
    });

    expect(screen.queryByTestId("developer-settings")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("preview-splash-button")
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("developer-mode-badge")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Secret Dev Mode")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Release Notes" })
    ).toBeInTheDocument();
    expect(screen.getByTestId("release-notes-panel")).toBeInTheDocument();
    expect(screen.getByTestId("release-notes-github-link")).toHaveAttribute(
      "href",
      "https://github.com/duhruh/ducks/releases/tag/v0.8.0"
    );
    expect(screen.getByTestId("release-notes-source-link")).toHaveAttribute(
      "href",
      "https://github.com/duhruh/ducks"
    );
    unmount();

    const devRedirect = renderSettings("/settings/developer", {}, false);
    expect(
      await screen.findByTestId("system-startup-card")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("developer-settings")).not.toBeInTheDocument();
    devRedirect.unmount();

    const netRedirect = renderSettings("/settings/network", {}, false);
    expect(
      await screen.findByTestId("system-startup-card")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("engine-config-card")).not.toBeInTheDocument();
    netRedirect.unmount();

    const { store } = renderSettings("/settings/developer", {}, true);

    expect(screen.getByTestId("developer-settings")).toBeInTheDocument();
    expect(screen.getByTestId("engine-config-card")).toBeInTheDocument();
    expect(screen.getByTestId("preview-splash-button")).toBeInTheDocument();
    expect(screen.getByTestId("developer-mode-badge")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("developer-mode-turn-off"));
    expect(store.getState().settings.ducks.developerMode).toBe(false);
    expect(
      await screen.findByTestId("system-startup-card")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("developer-settings")).not.toBeInTheDocument();
  });

  it("falls back to /releases/latest on 404 and handles offline failures gracefully", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: false, status: 404 } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: "v0.7.9",
          name: "v0.7.9",
          html_url: "https://github.com/duhruh/ducks/releases/tag/v0.7.9",
          body: "- Fallback release note item",
        }),
      } as Response);

    const { unmount } = renderSettings("/settings/updates", {
      updateStatus: {
        phase: "idle",
        currentVersion: "0.8.1-dev",
        message: "Ready",
      },
    });

    await waitFor(() => {
      expect(
        screen.getByText("Fallback release note item")
      ).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1][0]).toContain("/releases/latest");
    unmount();

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    renderSettings("/settings/updates", {
      updateStatus: {
        phase: "idle",
        currentVersion: "0.8.0",
        message: "Ready",
      },
    });

    expect(
      await screen.findByText(/Unable to load release notes while offline/i)
    ).toBeInTheDocument();
  });
});
