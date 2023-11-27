import DeleteIcon from "@mui/icons-material/Delete";
import TuneIcon from "@mui/icons-material/Tune";
import { ButtonGroup } from "@mui/material";
import React from "react";
import ButtonGroupIconButton from "../ButtonGroupIconButton";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  MidiPort,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const generatePorts = (nodeid, isConnectable, data, type, style) => {
  let PortType;
  let sourceTarget;
  if (type === "left") {
    PortType = LeftSidePort;
    sourceTarget = "target";
  } else if (type === "right") {
    PortType = RightSidePort;
    sourceTarget = "source";
  }

  const ports = data.ports.filter((port) => port.type === sourceTarget);

  const comps = ports.map((port, i) => {
    let PortDesign;
    if (port.id.includes("0")) {
      PortDesign = LeftPort;
    } else if (port.id.includes("1")) {
      PortDesign = RightPort;
    } else if (port.id.includes("69")) {
      PortDesign = MidiPort;
    }

    return (
      <PortType
        key={i}
        type={sourceTarget}
        id={port.id}
        isConnectable={isConnectable}
        position="left"
        isValidConnection={data.isConnectionValid}
        onConnect={data.onConnect}
      >
        <PortDesign active={data.isNodePortConnected(nodeid, port.id)} />
      </PortType>
    );
  });

  if (comps.length === 0) {
    return;
  }

  return <Jacks style={style}>{comps}</Jacks>;
};
const topBoxActions = (id, data) => {
  return (
    <ButtonGroup>
      <ButtonGroupIconButton
        id={"plugin-delete-button-" + id}
        data-testid={"launch-plugin-editor-" + data.index}
        onClick={(e) => data.launchPluginEditor(id, data)}
        disabled={!data.isCurrentGraphRunning()}
      >
        <TuneIcon />
      </ButtonGroupIconButton>
      <ButtonGroupIconButton
        data-testid={"delete-plugin-" + data.index}
        onClick={(e) => {
          data.deleteNode({ id });
        }}
      >
        <DeleteIcon />
      </ButtonGroupIconButton>
    </ButtonGroup>
  );
};

const PluginNode = ({ id, data, isConnectable, ...props }) => {
  return (
    <GenericNode
      {...props}
      data={data}
      id={id}
      isConnectable={isConnectable}
      title={data.instance.descriptiveName}
      subtitle={data.instance.version}
      justifyConnection="right"
      color="yellow"
      topBoxActions={topBoxActions(id, data)}
      leftPortsComponent={generatePorts(id, isConnectable, data, "left", {
        flexGrow: 1,
      })}
      rightPortsComponent={generatePorts(id, isConnectable, data, "right", {})}
    />
  );
};

export default PluginNode;
