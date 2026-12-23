import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftSidePort,
  MidiPort,
  PortLabel,
  PortRow,
} from "./GenericNode";

const MidiOutputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  const port = data.ports[0];
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      color="green"
      badge="MIDI OUT"
      title="MIDI Output"
      subtitle="All MIDI Outputs"
      justifyConnection="left"
      leftPortsComponent={
        port ? (
          <Jacks>
            <PortRow align="left">
              <LeftSidePort
                type="target"
                id={port.id}
                isConnectable={isConnectable}
                position={Position.Left}
                isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
                onConnect={(conn) => data.onConnect?.(conn)}
                data-testid="midi-output-input-0"
              >
                <MidiPort active={data.isNodePortConnected?.(id, port.id) ?? false} />
              </LeftSidePort>
              <PortLabel sx={{ color: "#4ade80" }}>MIDI</PortLabel>
            </PortRow>
          </Jacks>
        ) : null
      }
    />
  );
};

export default MidiOutputNode;
