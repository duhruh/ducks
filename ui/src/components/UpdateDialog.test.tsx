import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import configureTheme from "../theme";
import UpdateDialog from "./UpdateDialog";

function renderDialog(
  status: Parameters<typeof UpdateDialog>[0]["status"],
  callbacks?: Partial<Parameters<typeof UpdateDialog>[0]>
) {
  const onClose = vi.fn();
  const onDownload = vi.fn();
  const onApply = vi.fn();
  const onCheckAgain = vi.fn();

  render(
    <ThemeProvider theme={configureTheme()}>
      <UpdateDialog
        open
        status={status}
        onClose={onClose}
        onDownload={onDownload}
        onApply={onApply}
        onCheckAgain={onCheckAgain}
        {...callbacks}
      />
    </ThemeProvider>
  );

  return { onClose, onDownload, onApply, onCheckAgain };
}

describe("UpdateDialog", () => {
  it("shows version diff and triggers download when an update is available", () => {
    const { onDownload } = renderDialog({
      phase: "available",
      currentVersion: "0.1.0",
      targetVersion: "0.2.0",
      message: "Update v0.2.0 available",
    });

    expect(screen.getByText("Update Available")).toBeInTheDocument();
    expect(screen.getByText("v0.1.0 → v0.2.0")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("update-download-button"));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it("shows progress percentage while downloading", () => {
    renderDialog({
      phase: "downloading",
      currentVersion: "0.1.0",
      targetVersion: "0.2.0",
      progress: 48,
      message: "Downloading Ducks v0.2.0...",
    });

    expect(screen.getByText("Downloading Update")).toBeInTheDocument();
    expect(screen.getByText("48%")).toBeInTheDocument();
    expect(screen.getByText("Hide in Background")).toBeInTheDocument();
  });

  it("shows Restart & Install when ready", () => {
    const { onApply } = renderDialog({
      phase: "ready",
      currentVersion: "0.1.0",
      targetVersion: "0.2.0",
      progress: 100,
      message: "Ducks v0.2.0 is ready to install",
    });

    expect(screen.getByText("Update Ready")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("update-apply-button"));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
