import LockIcon from "@mui/icons-material/Lock";
import LockOpenIcon from "@mui/icons-material/LockOpen";
import { Box, Chip, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { Handle } from "@xyflow/react";
import { memo, type ReactNode } from "react";
import type { GraphNodeData } from "../../types/models";

const ACCENT_COLORS = {
  blue: "#2979ff",
  yellow: "#ffd43b",
  green: "#22c55e",
} as const;

const ACCENT_GLOWS = {
  blue: "#60a5fa",
  yellow: "#ffd43b",
  green: "#22c55e",
} as const;

const resolveAccent = (color?: string): string => {
  if (color === "green") return ACCENT_COLORS.green;
  if (color === "yellow") return ACCENT_COLORS.yellow;
  return ACCENT_COLORS.blue;
};

const resolveGlow = (color?: string): string => {
  if (color === "green") return ACCENT_GLOWS.green;
  if (color === "yellow") return ACCENT_GLOWS.yellow;
  return ACCENT_GLOWS.blue;
};

const Chassis = styled(Paper, {
  shouldForwardProp: (prop) =>
    prop !== "active" && prop !== "nodeColor" && prop !== "running",
})<{ active?: boolean; nodeColor?: string; running?: boolean }>(
  ({ active, nodeColor, running }) => {
    const accent = resolveAccent(nodeColor);
    const glow = resolveGlow(nodeColor);
    const borderColor = active
      ? alpha(glow, 0.9)
      : running
      ? alpha(accent, 0.55)
      : "rgba(148, 163, 184, 0.18)";
    const shadow = active
      ? `0 0 0 1px ${alpha(glow, 0.4)}, 0 0 22px 2px ${alpha(glow, 0.35)}, 0 12px 28px rgba(2, 6, 23, 0.65)`
      : running
      ? `0 0 18px 0 ${alpha(accent, 0.25)}, 0 10px 24px rgba(2, 6, 23, 0.6)`
      : "0 10px 24px rgba(2, 6, 23, 0.5)";

    return {
      minWidth: "248px",
      background: "#1d3f73",
      color: "#f8fafc",
      borderRadius: "10px",
      border: `1px solid ${borderColor}`,
      boxShadow: shadow,
      overflow: "hidden",
      transition: "box-shadow 180ms ease, border-color 180ms ease",
      backgroundImage: "none",
    };
  }
);

const AccentStripe = styled("div", {
  shouldForwardProp: (prop) => prop !== "nodeColor",
})<{ nodeColor?: string }>(({ nodeColor }) => ({
  height: "3px",
  width: "100%",
  background: resolveAccent(nodeColor),
}));

const HeaderBox = styled(Box)({
  display: "flex",
  flexDirection: "column",
  padding: "10px 12px 9px",
  gap: "6px",
  borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
  background: "linear-gradient(180deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0) 100%)",
});

const Patchbay = styled(Box, {
  shouldForwardProp: (prop) => prop !== "justifyAlign",
})<{ justifyAlign?: string }>(({ justifyAlign }) => ({
  background: "#122a4d",
  display: "flex",
  color: "#dbeafe",
  alignItems: "flex-start",
  flexDirection: "row",
  justifyContent:
    justifyAlign === "right"
      ? "flex-end"
      : justifyAlign === "space-between"
      ? "space-between"
      : "flex-start",
  padding: "10px 0",
  minHeight: "48px",
  gap: "8px",
}));

const PortHandleBase = styled(Handle)({
  border: 0,
  borderRadius: 0,
  background: "#1e293b",
  height: "28px",
  width: "28px",
  position: "static",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  transform: "none",
  flexShrink: 0,
  transition: "background 140ms ease, box-shadow 140ms ease",
  "&:hover": {
    background: "#334155",
  },
  "&:hover > div": {
    boxShadow: "0 0 10px 1px rgba(255, 212, 59, 0.65)",
    borderColor: "#ffd43b",
  },
  "&.react-flow__handle-connecting > div": {
    boxShadow: "0 0 12px 2px rgba(255, 212, 59, 0.85)",
    background: "#ffd43b",
    borderColor: "#ffea70",
  },
});

export const RightSidePort = styled(PortHandleBase)({
  borderTopLeftRadius: "999px",
  borderBottomLeftRadius: "999px",
  paddingLeft: "3px",
});

export const LeftSidePort = styled(PortHandleBase)({
  borderTopRightRadius: "999px",
  borderBottomRightRadius: "999px",
  paddingRight: "3px",
});

const PortJack = styled("div", {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ active }) => ({
  height: "16px",
  width: "16px",
  borderRadius: "100%",
  border: "3px solid",
  pointerEvents: "none",
  boxSizing: "border-box",
  background: active ? "#ffd43b" : "#071122",
  transition: "background 140ms ease, box-shadow 140ms ease, border-color 140ms ease",
}));

export const MidiPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ active }) => ({
  borderColor: "#22c55e",
  boxShadow: active
    ? "0 0 12px 1px rgba(255, 212, 59, 0.6), inset 0 0 4px rgba(34, 197, 94, 0.6)"
    : "inset 0 0 4px rgba(34, 197, 94, 0.35)",
}));

export const LeftPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ active }) => ({
  borderColor: "#fb7185",
  boxShadow: active
    ? "0 0 12px 1px rgba(255, 212, 59, 0.6), inset 0 0 4px rgba(251, 113, 133, 0.6)"
    : "inset 0 0 4px rgba(251, 113, 133, 0.3)",
}));

export const RightPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ active }) => ({
  borderColor: "#60a5fa",
  boxShadow: active
    ? "0 0 12px 1px rgba(255, 212, 59, 0.6), inset 0 0 4px rgba(96, 165, 250, 0.6)"
    : "inset 0 0 4px rgba(96, 165, 250, 0.3)",
}));

export const Jacks = styled(Box)({
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  "& .react-flow__handle": {
    cursor: "crosshair",
  },
});

export const PortRow = styled(Box, {
  shouldForwardProp: (prop) => prop !== "align",
})<{ align?: "left" | "right" }>(({ align }) => ({
  display: "flex",
  alignItems: "center",
  gap: "7px",
  flexDirection: align === "right" ? "row-reverse" : "row",
  justifyContent: "flex-start",
}));

export const PortLabel = styled(Typography)({
  fontSize: "0.66rem",
  fontWeight: 700,
  letterSpacing: "0.08em",
  color: "#94a3b8",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  userSelect: "none",
  lineHeight: 1,
});

export interface GenericNodeProps {
  id: string;
  data: GraphNodeData;
  selected?: boolean;
  title: string;
  subtitle?: string;
  badge?: string;
  extraButtons?: ReactNode;
  justifyConnection?: "left" | "right" | "flex-start" | "space-between";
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
    badge,
    extraButtons,
    justifyConnection,
    leftPortsComponent,
    rightPortsComponent,
    connectionTextComponent,
    topBoxActions,
    color,
  }: GenericNodeProps) => {
    const isDraggable = Boolean(data.draggable);
    const isRunning = data.isCurrentGraphRunning?.() ?? false;
    const accent = resolveAccent(color);

    return (
      <Chassis
        nodeColor={color}
        active={selected}
        running={isRunning}
        elevation={0}
        data-testid={`draggable-node-${id}`}
      >
        <AccentStripe nodeColor={color} />
        <HeaderBox>
          <Box
            sx={{
              display: "flex",
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 1,
            }}
          >
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.25 }}>
                <Box
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: isRunning ? "#22c55e" : alpha(accent, 0.75),
                    boxShadow: isRunning ? "0 0 8px #22c55e" : "none",
                    flexShrink: 0,
                  }}
                />
                {badge && (
                  <Chip
                    label={badge}
                    size="small"
                    sx={{
                      height: 16,
                      fontSize: "0.6rem",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      color: accent,
                      bgcolor: alpha(accent, 0.14),
                      border: `1px solid ${alpha(accent, 0.3)}`,
                      "& .MuiChip-label": { px: 0.75 },
                    }}
                  />
                )}
              </Box>
              <Typography
                variant="subtitle2"
                noWrap
                sx={{
                  fontWeight: 700,
                  fontSize: "0.9rem",
                  color: "#f1f5f9",
                  lineHeight: 1.25,
                }}
              >
                {title}
              </Typography>
              {subtitle && (
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    display: "block",
                    color: "#94a3b8",
                    fontSize: "0.7rem",
                    lineHeight: 1.2,
                    mt: 0.25,
                  }}
                >
                  {subtitle}
                </Typography>
              )}
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}>
              {extraButtons}
              <Tooltip title={isDraggable ? "Lock node position" : "Unlock node position"}>
                <IconButton
                  size="small"
                  onClick={() => {
                    data.onNodeLocked?.(id, data);
                  }}
                  data-testid={`lock-node-${id}`}
                  aria-label={isDraggable ? "Lock Node" : "Unlock Node"}
                  sx={{
                    color: isDraggable ? "#94a3b8" : accent,
                    bgcolor: isDraggable ? "transparent" : alpha(accent, 0.12),
                    border: "1px solid rgba(148, 163, 184, 0.14)",
                    borderRadius: "6px",
                    p: 0.5,
                    "&:hover": {
                      bgcolor: alpha(accent, 0.18),
                      color: "#f8fafc",
                    },
                  }}
                >
                  {isDraggable ? (
                    <LockOpenIcon sx={{ fontSize: 15 }} />
                  ) : (
                    <LockIcon sx={{ fontSize: 15 }} />
                  )}
                </IconButton>
              </Tooltip>
            </Box>
          </Box>
          {topBoxActions && (
            <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 0.5 }}>
              {topBoxActions}
            </Box>
          )}
        </HeaderBox>
        <Patchbay justifyAlign={justifyConnection}>
          {leftPortsComponent}
          {connectionTextComponent}
          {rightPortsComponent}
        </Patchbay>
      </Chassis>
    );
  }
);

GenericNode.displayName = "GenericNode";

export default GenericNode;
