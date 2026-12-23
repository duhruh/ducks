import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  RightPort,
} from "./GenericNode";

const AudioOutputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      title="Audio Output"
      subtitle={data.device}
      justifyConnection="flex-start"
      leftPortsComponent={
        <Jacks>
          {data.ports[0] && (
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
          )}
          {data.ports[1] && (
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
          )}
        </Jacks>
      }
    />
  );
};

export default AudioOutputNode;
