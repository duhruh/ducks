import React from "react";
import GenericNode, {
  Jacks,
  LeftPort,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const AudioInputNode = ({ data, id, isConnectable, ...props }) => {
  return (
    <GenericNode
      {...props}
      data={data}
      id={id}
      isConnectable={isConnectable}
      title="Audio Input"
      subtitle={data.device}
      justifyConnection="right"
      rightPortsComponent={
        <Jacks>
          <RightSidePort
            type="source"
            id={data.ports[0].id}
            isConnectable={isConnectable}
            position="right"
            isValidConnection={data.isConnectionValid}
            onConnect={data.onConnect}
            data-testid={"audio-input-output-0"}
          >
            <LeftPort active={data.isNodePortConnected(id, data.ports[0].id)} />
          </RightSidePort>
          <RightSidePort
            type="source"
            id={data.ports[1].id}
            isConnectable={isConnectable}
            position="right"
            isValidConnection={data.isConnectionValid}
            onConnect={data.onConnect}
            data-testid={"audio-input-output-1"}
          >
            <RightPort
              active={data.isNodePortConnected(id, data.ports[1].id)}
            />
          </RightSidePort>
        </Jacks>
      }
    />
  );
};

export default AudioInputNode;
