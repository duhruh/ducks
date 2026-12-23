import { Box, ButtonGroup, Paper, Switch, Tooltip, Typography, type TooltipProps } from "@mui/material";
import { alpha, styled, type Theme } from "@mui/material/styles";
import { Handle } from "@xyflow/react";
import { memo, type ReactNode } from "react";
import type { GraphNodeData } from "../../types/models";

const boxShadow = (color: string | undefined, theme: Theme, active?: boolean): string => {
  if (!active) {
    return "";
  }
  let co: string;
  switch (color) {
    case "green":
      co = theme.palette.success.light;
      break;
    case "yellow":
      co = theme.palette.warning.light;
      break;
    default:
      co = theme.palette.primary.light;
  }
  return `0px 0px 17px 4px ${alpha(co, 0.9)}`;
};

const backgroundColor = (color: string | undefined, theme: Theme): string => {
  switch (color) {
    case "green":
      return theme.palette.success.dark;
    case "yellow":
      return theme.palette.warning.dark;
    default:
      return theme.palette.primary.dark;
  }
};

const StyledPaper = styled(Paper, {
  shouldForwardProp: (prop) => prop !== "active" && prop !== "nodeColor",
})<{ active?: boolean; nodeColor?: string }>(({ theme, active, nodeColor }) => ({
  minWidth: "250px",
  background: backgroundColor(nodeColor, theme),
  color: theme.palette.common.white,
  boxShadow: boxShadow(nodeColor, theme, active),
}));

const ConnectionsBox = styled(Box, {
  shouldForwardProp: (prop) => prop !== "justifyAlign",
})<{ justifyAlign?: string }>(({ theme, justifyAlign }) => ({
  background: theme.palette.common.white,
  display: "flex",
  color: theme.palette.common.black,
  alignItems: "center",
  flexDirection: "row",
  justifyContent: justifyAlign === "right" ? "flex-end" : "flex-start",
  padding: "10px 0",
}));

const audioDeviceColor = (color: string | undefined, theme: Theme): string => {
  switch (color) {
    case "green":
      return theme.palette.success.light;
    case "yellow":
      return theme.palette.warning.light;
    default:
      return theme.palette.primary.light;
  }
};

const AudioDeviceText = styled(Typography, {
  shouldForwardProp: (prop) => prop !== "nodeColor",
})<{ nodeColor?: string }>(({ theme, nodeColor }) => ({
  color: audioDeviceColor(nodeColor, theme),
  fontWeight: theme.typography.fontWeightMedium,
  fontSize: "1rem",
}));

const Port = styled(Handle)(({ theme }) => ({
  border: 0,
  borderRadius: 0,
  background: theme.palette.grey[700],
  height: "30px",
  width: "30px",
  position: "static",
  display: "flex",
  justifyContent: "center",
  flexFlow: "row",
  alignItems: "center",
  right: "0px",
  transform: "none",
}));

export const RightSidePort = styled(Port)({
  borderTopLeftRadius: "100%",
  borderBottomLeftRadius: "100%",
});

export const LeftSidePort = styled(Port)({
  borderTopRightRadius: "100%",
  borderBottomRightRadius: "100%",
});

const PortJack = styled("div", {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ theme, active }) => ({
  height: "20px",
  width: "20px",
  borderRadius: "100%",
  border: "5px solid",
  pointerEvents: "none",
  background: active ? theme.palette.warning.light : "",
}));

const portBoxShadow = (active: boolean | undefined, color: string, theme: Theme): string => {
  if (!active) {
    return "";
  }
  let co: string;
  switch (color) {
    case "green":
      co = theme.palette.success.light;
      break;
    case "red":
      co = theme.palette.error.main;
      break;
    default:
      co = theme.palette.common.white;
  }
  return `0px 0px 20px 0px ${alpha(co, 0.5)}`;
};

export const MidiPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ theme, active }) => ({
  borderColor: theme.palette.success.light,
  boxShadow: portBoxShadow(active, "green", theme),
}));

export const LeftPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ theme, active }) => ({
  borderColor: theme.palette.error.light,
  boxShadow: portBoxShadow(active, "red", theme),
}));

export const RightPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ theme, active }) => ({
  borderColor: theme.palette.common.white,
  boxShadow: portBoxShadow(active, "white", theme),
}));

export const Jacks = styled(Box)(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  gap: "5px",
  "& > div.react-flow__handle-connecting > div": {
    boxShadow: portBoxShadow(true, "white", theme),
    background: theme.palette.warning.light,
  },
  "& > div.react-flow__handle": {
    cursor: "pointer",
  },
}));

const TopBox = styled(Box)(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  padding: "10px",
  gap: "5px",
  borderBottom: `1px solid ${theme.palette.common.black}`,
}));

function ButtonGroupTooltip(
  props: TooltipProps & { disableElevation?: boolean; fullWidth?: boolean; variant?: string }
) {
  const { disableElevation: _d, fullWidth: _f, variant: _v, ...tooltipProps } = props;
  void _d;
  void _f;
  void _v;
  return <Tooltip {...tooltipProps} />;
}

const StyledSwitch = styled(Switch)(({ theme }) => ({
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: theme.palette.common.white,
  },
}));

export interface GenericNodeProps {
  id: string;
  data: GraphNodeData;
  selected?: boolean;
  title: string;
  subtitle?: string;
  extraButtons?: ReactNode;
  justifyConnection?: "left" | "right" | "flex-start";
  leftPortsComponent?: ReactNode;
  rightPortsComponent?: ReactNode;
  connectionTextComponent?: ReactNode;
  topBoxActions?: ReactNode;
  color?: string;
}

const GenericNode = memo(
  ({
    id,
    data,
    selected,
    title,
    subtitle,
    extraButtons,
    justifyConnection,
    leftPortsComponent,
    rightPortsComponent,
    connectionTextComponent,
    topBoxActions,
    color,
  }: GenericNodeProps) => {
    const isDraggable = Boolean(data.draggable);
    return (
      <StyledPaper
        nodeColor={color}
        active={selected}
        data-testid={`draggable-node-${id}`}
      >
        <TopBox>
          <Box sx={{ display: "flex", flexDirection: "row" }}>
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h6">{title}</Typography>
              <AudioDeviceText nodeColor={color}>{subtitle}</AudioDeviceText>
            </Box>
            <Box>
              <ButtonGroup>
                {extraButtons}
                <ButtonGroupTooltip
                  title={isDraggable ? "Lock Node" : "Unlock Node"}
                >
                  <StyledSwitch
                    checked={!isDraggable}
                    onChange={() => {
                      data.onNodeLocked?.(id, data);
                    }}
                    size="small"
                    color="default"
                    data-testid={`lock-node-${id}`}
                  />
                </ButtonGroupTooltip>
              </ButtonGroup>
            </Box>
          </Box>
          <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
            {topBoxActions}
          </Box>
        </TopBox>
        <ConnectionsBox justifyAlign={justifyConnection}>
          {leftPortsComponent}
          {connectionTextComponent}
          {rightPortsComponent}
        </ConnectionsBox>
      </StyledPaper>
    );
  }
);

GenericNode.displayName = "GenericNode";

export default GenericNode;
