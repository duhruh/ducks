import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  PortLabel,
  PortRow,
  RightPort,
} from "./GenericNode";

const AudioOutputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      color="blue"
      badge="AUDIO OUT"
      title="Audio Output"
      subtitle={data.device || "System Output"}
      justifyConnection="flex-start"
      leftPortsComponent={
        <Jacks>
          {data.ports[0] && (
            <PortRow align="left">
              <LeftSidePort
                type="target"
                id={data.ports[0].id}
                isConnectable={isConnectable}
                position={Position.Left}
                isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
                onConnect={(conn) => data.onConnect?.(conn)}
                data-testid="audio-output-input-0"
              >
                <LeftPort
                  active={data.isNodePortConnected?.(id, data.ports[0].id) ?? false}
                />
              </LeftSidePort>
              <PortLabel>IN L</PortLabel>
            </PortRow>
          )}
          {data.ports[1] && (
            <PortRow align="left">
              <LeftSidePort
                type="target"
                id={data.ports[1].id}
                isConnectable={isConnectable}
                position={Position.Left}
                isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
                onConnect={(conn) => data.onConnect?.(conn)}
                data-testid="audio-output-input-1"
              >
                <RightPort
                  active={data.isNodePortConnected?.(id, data.ports[1].id) ?? false}
                />
              </LeftSidePort>
              <PortLabel>IN R</PortLabel>
            </PortRow>
          )}
        </Jacks>
      }
    />
  );
};

export default AudioOutputNode;
