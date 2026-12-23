import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  MidiPort,
  PortLabel,
  PortRow,
  RightSidePort,
} from "./GenericNode";

const MidiInputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  const port = data.ports[0];
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      color="green"
      badge="MIDI IN"
      title="MIDI Input"
      subtitle="All MIDI Inputs"
      justifyConnection="right"
      rightPortsComponent={
        port ? (
          <Jacks>
            <PortRow align="right">
              <RightSidePort
                type="source"
                id={port.id}
                isConnectable={isConnectable}
                position={Position.Right}
                isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
                onConnect={(conn) => data.onConnect?.(conn)}
                data-testid="midi-input-output-0"
              >
                <MidiPort active={data.isNodePortConnected?.(id, port.id) ?? false} />
              </RightSidePort>
              <PortLabel sx={{ color: "#4ade80" }}>MIDI</PortLabel>
            </PortRow>
          </Jacks>
        ) : null
      }
    />
  );
};

export default MidiInputNode;
