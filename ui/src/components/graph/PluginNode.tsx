import DeleteIcon from "@mui/icons-material/Delete";
import TuneIcon from "@mui/icons-material/Tune";
import { ButtonGroup } from "@mui/material";
import { Position, type NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import type { FlowGraphNode, GraphNodeData } from "../../types/models";
import ButtonGroupIconButton from "../ButtonGroupIconButton";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  MidiPort,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const generatePorts = (
  nodeId: string,
  isConnectable: boolean,
  data: GraphNodeData,
  side: "left" | "right",
  style: CSSProperties
) => {
  const PortType = side === "left" ? LeftSidePort : RightSidePort;
  const sourceTarget: "target" | "source" = side === "left" ? "target" : "source";
  const handlePosition = side === "left" ? Position.Left : Position.Right;

  const ports = data.ports.filter((port) => port.type === sourceTarget);
  if (ports.length === 0) {
    return null;
  }

  return (
    <Jacks style={style}>
      {ports.map((port, i) => {
        const PortDesign = port.id.includes("0")
          ? LeftPort
          : port.id.includes("1")
          ? RightPort
          : MidiPort;

        return (
          <PortType
            key={i}
            type={sourceTarget}
            id={port.id}
            isConnectable={isConnectable}
            position={handlePosition}
            isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
            onConnect={(conn) => data.onConnect?.(conn)}
          >
            <PortDesign active={data.isNodePortConnected?.(nodeId, port.id) ?? false} />
          </PortType>
        );
      })}
    </Jacks>
  );
};

const PluginNode = ({ id, data, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  const isRunning = data.isCurrentGraphRunning?.() ?? false;
  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      title={data.instance?.descriptiveName ?? data.name ?? "Plugin"}
      subtitle={data.instance?.version ?? ""}
      justifyConnection="right"
      color="yellow"
      topBoxActions={
        <ButtonGroup>
          <ButtonGroupIconButton
            id={`plugin-edit-button-${id}`}
            data-testid={`launch-plugin-editor-${data.index ?? 0}`}
            onClick={() => data.launchPluginEditor?.(id, data)}
            disabled={!isRunning}
          >
            <TuneIcon />
          </ButtonGroupIconButton>
          <ButtonGroupIconButton
            data-testid={`delete-plugin-${data.index ?? 0}`}
            onClick={() => data.deleteNode?.({ id })}
          >
            <DeleteIcon />
          </ButtonGroupIconButton>
        </ButtonGroup>
      }
      leftPortsComponent={generatePorts(id, isConnectable, data, "left", {
        flexGrow: 1,
      })}
      rightPortsComponent={generatePorts(id, isConnectable, data, "right", {})}
    />
  );
};

export default PluginNode;
