import React from "react";
import GenericNode, { Jacks, LeftSidePort, MidiPort } from "./GenericNode";

const MidiOutputNode = ({ data, id, isConnectable, ...props }) => {
  return (
    <GenericNode
      {...props}
      data={data}
      id={id}
      color="green"
      isConnectable={isConnectable}
      title="Midi Output"
      subtitle="All Midi Outputs"
      justifyConnection="left"
      rightPortsComponent={
        <Jacks>
          <LeftSidePort
            type="target"
            id={data.ports[0].id}
            isConnectable={isConnectable}
            position="left"
            isValidConnection={data.isConnectionValid}
            onConnect={data.onConnect}
            data-testid={"midi-output-input-0"}
          >
            <MidiPort active={data.isNodePortConnected(id, data.ports[0].id)} />
          </LeftSidePort>
        </Jacks>
      }
    />
  );
};

export default MidiOutputNode;
