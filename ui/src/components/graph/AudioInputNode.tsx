import { Position, type NodeProps } from "@xyflow/react";
import type { FlowGraphNode } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftPort,
  PortLabel,
  PortRow,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const AudioInputNode = ({ data, id, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      color="blue"
      badge="AUDIO IN"
      title="Audio Input"
      subtitle={data.device || "System Input"}
      justifyConnection="right"
      rightPortsComponent={
        <Jacks>
          {data.ports[0] && (
            <PortRow align="right">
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
              <PortLabel>OUT L</PortLabel>
            </PortRow>
          )}
          {data.ports[1] && (
            <PortRow align="right">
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
              <PortLabel>OUT R</PortLabel>
            </PortRow>
          )}
        </Jacks>
      }
    />
  );
};

export default AudioInputNode;
