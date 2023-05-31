import React from "react";
import GenericNode, { Jacks, MidiPort, RightSidePort } from "./GenericNode";

const MidiInputNode = ({ data, id, isConnectable, ...props }) => {
  return (
    <GenericNode
      {...props}
      data={data}
      id={id}
      color="green"
      isConnectable={isConnectable}
      title="Midi Input"
      subtitle="All Midi Inputs"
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
            data-testid={"midi-input-output-0"}
          >
            <MidiPort active={data.isNodePortConnected(id, data.ports[0].id)} />
          </RightSidePort>
        </Jacks>
      }
    />
  );
};

export default MidiInputNode;
