import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, { Jacks, LeftSidePort, MidiPort } from "./GenericNode";

const MidiOutputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  const port = data.ports[0];
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      color="green"
      title="Midi Output"
      subtitle="All Midi Outputs"
      justifyConnection="left"
      leftPortsComponent={
        port ? (
          <Jacks>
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
          </Jacks>
        ) : null
      }
    />
  );
};

export default MidiOutputNode;
