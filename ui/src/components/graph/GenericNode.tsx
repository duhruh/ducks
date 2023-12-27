import { ButtonGroup, Paper, Switch, Tooltip, Typography } from "@mui/material";
import { alpha, Box, styled } from "@mui/system";
import React, { memo } from "react";
import { Handle } from "react-flow-renderer";

const boxShadow = (color, theme, active) => {
  if (!active) {
    return "";
  }
  let co = "";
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

  return ["0px 0px 17px 4px", alpha(co, 0.9)].join(" ");
};

const backGroundColor = (color, theme) => {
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
  shouldForwardProp: (prop) => prop !== "active" && prop !== "color",
})(({ theme, active, color }) => ({
  minWidth: "250px",
  background: backGroundColor(color, theme),
  color: theme.palette.common.white,
  boxShadow: boxShadow(color, theme, active),
}));

const ConnectionsBox = styled(Box, {
  shouldForwardProp: (prop) => prop !== "jsilly",
})(({ theme, jsilly }) => ({
  background: theme.palette.common.white,
  display: "flex",
  color: theme.palette.common.black,
  alignItems: "center",
  flexDirection: "row",
  justifyContent: jsilly === "right" ? "flex-end" : "flex-start",
  padding: "10px 0",
}));

const audioDeviceColor = (color, theme) => {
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
  shouldForwardProp: (prop) => prop !== "color",
})(({ theme, color }) => ({
  color: audioDeviceColor(color, theme),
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
  verticalAlign: "center",
  flexFlow: "row",
  alignItems: "center",
  right: "0px",
  transform: "none",
}));

const RightSidePort = styled(Port)(({ theme }) => ({
  borderTopLeftRadius: "100%",
  borderBottomLeftRadius: "100%",
}));
const LeftSidePort = styled(Port)(({ theme }) => ({
  borderTopRightRadius: "100%",
  borderBottomRightRadius: "100%",
}));

const PortJack = styled("div", {
  shouldForwardProp: (prop) => prop !== "active",
})(({ theme, active }) => ({
  height: "20px",
  width: "20px",
  borderRadius: "100%",
  border: "5px solid",
  pointerEvents: "none",
  background: active ? theme.palette.warning.light : "",
  //   boxShadow: active
  //     ? "inset 0px 0px 9px 0px " + theme.palette.primary.light
  //     : "",
}));

const portBoxShadow = (active, color, theme) => {
  if (!active) {
    return "";
  }
  let co = "";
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

  return "0px 0px 20px 0px " + alpha(co, 0.5);
};
const MidiPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})(({ theme, active }) => ({
  borderColor: theme.palette.success.light,
  boxShadow: portBoxShadow(active, "green", theme),
}));

const LeftPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})(({ theme, active }) => ({
  borderColor: theme.palette.error.light,
  boxShadow: portBoxShadow(active, "red", theme),
}));

const RightPort = styled(PortJack, {
  shouldForwardProp: (prop) => prop !== "active",
})(({ theme, active }) => ({
  borderColor: theme.palette.common.white,
  boxShadow: portBoxShadow(active, "white", theme),
}));

const Jacks = styled(Box)(({ theme }) => ({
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
  borderBottom: "1px solid " + theme.palette.common.black,
}));
// const StyledPaper = styled(Paper)(({ theme }) => ({}));

// const generateLeftJacks = ()=>{

// }

function ButtonGroupTooltip(props) {
  const { disableElevation, fullWidth, variant, ...switchProps } = props;
  return <Tooltip {...switchProps} />;
}
const StyledSwitch = styled(Switch)(({ theme }) => ({
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: theme.palette.common.white,
  },
}));
export { Jacks, RightSidePort, LeftSidePort, LeftPort, RightPort, MidiPort };
export default memo(
  ({
    id,
    data,
    isConnectable,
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
  }) => {
    return (
      <StyledPaper
        color={color}
        active={selected}
        data-testid={"draggable-node-" + id}
      >
        <TopBox>
          <Box sx={{ display: "flex", flexDirection: "row" }}>
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h6">{title}</Typography>
              <AudioDeviceText color={color}>{subtitle}</AudioDeviceText>
            </Box>
            <Box>
              <ButtonGroup>
                {extraButtons}
                <ButtonGroupTooltip
                  title={data.draggable ? "Lock Node" : "Unlock Node"}
                >
                  <StyledSwitch
                    checked={!data.draggable}
                    onChange={(e) => {
                      data.onNodeLocked(id, data);
                    }}
                    size="small"
                    color="default"
                    data-testid={"lock-node-" + id}
                  />
                </ButtonGroupTooltip>
              </ButtonGroup>
            </Box>
          </Box>
          <Box style={{ display: "flex", justifyContent: "flex-end" }}>
            {topBoxActions}
          </Box>
        </TopBox>
        <ConnectionsBox jsilly={justifyConnection}>
          {leftPortsComponent}
          {connectionTextComponent}
          {rightPortsComponent}
        </ConnectionsBox>
      </StyledPaper>
    );
  }
);
