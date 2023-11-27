import React from "react";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  RightPort,
} from "./GenericNode";

const AudioOutputNode = ({ data, id, isConnectable, ...props }) => {
  return (
    <GenericNode
      {...props}
      data={data}
      id={id}
      isConnectable={isConnectable}
      title="Audio Output"
      subtitle={data.device}
      justifyConnection="flex-start"
      leftPortsComponent={
        <Jacks>
          <LeftSidePort
            type="target"
            id={data.ports[0].id}
            isConnectable={isConnectable}
            position="right"
            isValidConnection={data.isConnectionValid}
            onConnect={data.onConnect}
            data-testid={"audio-output-input-0"}
          >
            <LeftPort active={data.isNodePortConnected(id, data.ports[0].id)} />
          </LeftSidePort>
          <LeftSidePort
            type="target"
            id={data.ports[1].id}
            isConnectable={isConnectable}
            position="right"
            isValidConnection={data.isConnectionValid}
            onConnect={data.onConnect}
            data-testid={"audio-output-input-1"}
          >
            <RightPort
              active={data.isNodePortConnected(id, data.ports[1].id)}
            />
          </LeftSidePort>
        </Jacks>
      }
    />
  );
};

export default AudioOutputNode;
