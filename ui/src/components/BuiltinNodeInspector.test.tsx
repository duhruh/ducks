import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import { MidiProvider, useMidiLearn } from "../contexts/MidiContext";
import { buildBuiltinPluginInfo } from "../data/builtinPlugins";
import rootReducer from "../reducers";
import { midiService } from "../services/MidiService";
import type { FlowGraphNode } from "../types/models";
import BuiltinNodeInspector from "./BuiltinNodeInspector";

const MidiToggle = () => {
  const { toggleMidiMapMode } = useMidiLearn();
  return (
    <button type="button" data-testid="toggle-midi" onClick={toggleMidiMapMode}>
      MIDI
    </button>
  );
};

describe("BuiltinNodeInspector", () => {
  it("renders Ducks Denoise controls and dispatches mode, bypass, and reset changes", () => {
    const store = configureStore({ reducer: rootReducer });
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
      <Provider store={store}>
        <MidiProvider>
          <BuiltinNodeInspector
            node={node}
            isLive={true}
            onChangeParameter={onChangeParameter}
            onClose={onClose}
          />
        </MidiProvider>
      </Provider>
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

  it("binds a graph DSP parameter to a MIDI knob in Learn mode", async () => {
    const store = configureStore({ reducer: rootReducer });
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
      <Provider store={store}>
        <MidiProvider>
          <MidiToggle />
          <BuiltinNodeInspector
            node={node}
            graphId="Broadcast Voice"
            isLive={true}
            onChangeParameter={vi.fn()}
            onClose={vi.fn()}
          />
        </MidiProvider>
      </Provider>
    );

    fireEvent.click(screen.getByTestId("toggle-midi"));
    const bindBtn = screen.getByTestId(
      "midi-bind-graph:Broadcast Voice:denoise-1:Strength"
    );
    fireEvent.click(bindBtn);
    midiService.handleIncomingMessage(
      new Uint8Array([0xb0, 21, 95]),
      "MPK Mini"
    );

    await waitFor(() => {
      expect(
        store.getState().midi.mappings[
          "graph:Broadcast Voice:denoise-1:Strength"
        ]
      ).toMatchObject({
        deviceName: "MPK Mini",
        channel: 0,
        kind: "cc",
        control: 21,
      });
    });
  });
});
