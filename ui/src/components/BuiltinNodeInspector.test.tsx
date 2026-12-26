import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildBuiltinPluginInfo } from "../data/builtinPlugins";
import type { FlowGraphNode } from "../types/models";
import BuiltinNodeInspector from "./BuiltinNodeInspector";

describe("BuiltinNodeInspector", () => {
  it("renders Ducks Denoise controls and dispatches mode, bypass, and reset changes", () => {
    const onChangeParameter = vi.fn();
    const onClose = vi.fn();
    const node: FlowGraphNode = {
      id: "denoise-1",
      type: "Plugin",
      position: { x: 0, y: 0 },
      data: {
        isLocked: false,
        name: "Ducks Denoise",
        ports: [],
        instance: buildBuiltinPluginInfo("Ducks Denoise", {
          Mode: 0,
          Strength: 60,
        }),
      },
    };

    render(
      <BuiltinNodeInspector
        node={node}
        isLive={true}
        onChangeParameter={onChangeParameter}
        onClose={onClose}
      />
    );

    expect(screen.getByText("Ducks Denoise")).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(
      screen.getByText("Live — adjusting audio engine in real time")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Studio" }));
    expect(onChangeParameter).toHaveBeenCalledWith("denoise-1", "Mode", 1);

    fireEvent.click(screen.getByLabelText("Bypass"));
    expect(onChangeParameter).toHaveBeenCalledWith("denoise-1", "Bypass", 1);

    onChangeParameter.mockClear();
    fireEvent.click(screen.getByTestId("inspector-reset-button"));
    expect(onChangeParameter).toHaveBeenCalledWith("denoise-1", "Mode", 0);
    expect(onChangeParameter).toHaveBeenCalledWith("denoise-1", "Strength", 0.85);

    fireEvent.click(screen.getByTestId("inspector-close-button"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
