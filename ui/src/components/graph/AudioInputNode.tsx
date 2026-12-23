import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftPort,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const AudioInputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      title="Audio Input"
      subtitle={data.device}
      justifyConnection="right"
      rightPortsComponent={
        <Jacks>
          {data.ports[0] && (
            <RightSidePort
              type="source"
              id={data.ports[0].id}
              isConnectable={isConnectable}
              position={Position.Right}
              isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
              onConnect={(conn) => data.onConnect?.(conn)}
              data-testid="audio-input-output-0"
            >
              <LeftPort
                active={data.isNodePortConnected?.(id, data.ports[0].id) ?? false}
              />
            </RightSidePort>
          )}
          {data.ports[1] && (
            <RightSidePort
              type="source"
              id={data.ports[1].id}
              isConnectable={isConnectable}
              position={Position.Right}
              isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
              onConnect={(conn) => data.onConnect?.(conn)}
              data-testid="audio-input-output-1"
            >
              <RightPort
                active={data.isNodePortConnected?.(id, data.ports[1].id) ?? false}
              />
            </RightSidePort>
          )}
        </Jacks>
      }
    />
  );
};

export default AudioInputNode;
