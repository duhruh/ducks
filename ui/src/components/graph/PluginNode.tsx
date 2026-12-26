import DeleteIcon from "@mui/icons-material/Delete";
import TuneIcon from "@mui/icons-material/Tune";
import { Box, IconButton, Tooltip } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Position, type NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import type { FlowGraphNode, GraphNodeData, PortInfo } from "../../types/models";
import GenericNode, {
  Jacks,
  LeftPort,
  LeftSidePort,
  MidiPort,
  PortLabel,
  PortRow,
  RightPort,
  RightSidePort,
} from "./GenericNode";

const formatPortLabel = (port: PortInfo, side: "left" | "right", audioIdx: number): string => {
  if (port.isMidi) {
    return "MIDI";
  }
  const prefix = side === "left" ? "IN" : "OUT";
  if (audioIdx === 0) return `${prefix} L`;
  if (audioIdx === 1) return `${prefix} R`;
  return `${prefix} ${audioIdx + 1}`;
};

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
    return <Box sx={{ flexGrow: 1 }} />;
  }

  let audioIndex = 0;

  return (
    <Jacks style={style}>
      {ports.map((port, i) => {
        const isMidi = port.isMidi;
        const currentAudioIdx = isMidi ? -1 : audioIndex++;
        const PortDesign = isMidi
          ? MidiPort
          : currentAudioIdx % 2 === 0
          ? LeftPort
          : RightPort;
        const label = formatPortLabel(port, side, currentAudioIdx);

        return (
          <PortRow key={port.id || i} align={side}>
            <PortType
              type={sourceTarget}
              id={port.id}
              isConnectable={isConnectable}
              position={handlePosition}
              isValidConnection={(conn) => data.isConnectionValid?.(conn) ?? true}
              onConnect={(conn) => data.onConnect?.(conn)}
            >
              <PortDesign active={data.isNodePortConnected?.(nodeId, port.id) ?? false} />
            </PortType>
            <PortLabel sx={{ color: isMidi ? "#4ade80" : "#94a3b8" }}>{label}</PortLabel>
          </PortRow>
        );
      })}
    </Jacks>
  );
};

const PluginNode = ({ id, data, isConnectable, selected }: NodeProps<FlowGraphNode>) => {
  const isRunning = data.isCurrentGraphRunning?.() ?? false;
  const format = data.instance?.pluginFormatName?.toUpperCase();
  const isBuiltin = format === "DUCKS";
  const canOpenEditor = isBuiltin || isRunning;
  const badge = isBuiltin
    ? "DUCKS DSP"
    : format
    ? `${format}${data.instance?.isInstrument ? " INST" : " FX"}`
    : "PLUGIN";
  const subtitleParts = [data.instance?.manufacturerName, data.instance?.version].filter(Boolean);
  const subtitle = subtitleParts.join(" · ");

  return (
    <GenericNode
      data={data}
      id={id}
      selected={selected}
      badge={badge}
      title={data.instance?.descriptiveName ?? data.name ?? "Plugin"}
      subtitle={subtitle}
      justifyConnection="space-between"
      color="yellow"
      topBoxActions={
        <Box sx={{ display: "flex", gap: 0.5 }}>
          <Tooltip
            title={
              isBuiltin
                ? "Open Ducks controls"
                : isRunning
                ? "Open plugin GUI"
                : "Run graph to open plugin GUI"
            }
          >
            <span>
              <IconButton
                id={`plugin-edit-button-${id}`}
                data-testid={`launch-plugin-editor-${data.index ?? 0}`}
                onClick={() => data.launchPluginEditor?.(id, data)}
                disabled={!canOpenEditor}
                size="small"
                sx={{
                  color: canOpenEditor ? "#ffd43b" : "#475569",
                  bgcolor: canOpenEditor ? alpha("#ffd43b", 0.1) : "rgba(15, 23, 42, 0.5)",
                  border: `1px solid ${
                    canOpenEditor ? alpha("#ffd43b", 0.35) : "rgba(148, 163, 184, 0.12)"
                  }`,
                  borderRadius: "6px",
                  p: 0.5,
                  "&:hover": {
                    bgcolor: alpha("#ffd43b", 0.2),
                  },
                }}
              >
                <TuneIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Remove plugin node">
            <IconButton
              data-testid={`delete-plugin-${data.index ?? 0}`}
              onClick={() => data.deleteNode?.({ id })}
              size="small"
              sx={{
                color: "#fb7185",
                bgcolor: alpha("#f43f5e", 0.08),
                border: `1px solid ${alpha("#f43f5e", 0.22)}`,
                borderRadius: "6px",
                p: 0.5,
                "&:hover": {
                  bgcolor: alpha("#f43f5e", 0.2),
                },
              }}
            >
              <DeleteIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Tooltip>
        </Box>
      }
      leftPortsComponent={generatePorts(id, isConnectable, data, "left", {
        flexGrow: 1,
      })}
      rightPortsComponent={generatePorts(id, isConnectable, data, "right", {})}
    />
  );
};

export default PluginNode;
