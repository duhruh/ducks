import ClearIcon from "@mui/icons-material/Clear";
import CropSquareIcon from "@mui/icons-material/CropSquare";
import FilterNoneIcon from "@mui/icons-material/FilterNone";
import RemoveIcon from "@mui/icons-material/Remove";
import { Typography } from "@mui/material";
import Box from "@mui/material/Box";
import ButtonGroup from "@mui/material/ButtonGroup";
import { styled } from "@mui/material/styles";
import React, { Component } from "react";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const StyledTopBar = styled(Box)(({ theme }) => ({
  height: "30px",
  backgroundColor: theme.palette.primary.main,
  display: "flex",
  flexDirection: "row",
  width: "100%",
}));
const StyledTitleBar = styled(Box)({
  WebkitAppRegion: "drag",
  width: "100%",
  alignItems: "center",
  flexDirection: "row",
  textAlign: "center",
});

const StyledTitle = styled(Box)({
  display: "flex",
  height: "100%",
  padding: "0",
  margin: "0",
  alignItems: "center",
  justifyContent: "center",
});

export default class TopBar extends Component {
  componentDidMount = () => {
    this.props.windowService.registerCallbacks({
      onRestored: this.props.onWindowRestored,
      onMaximized: this.props.onWindowMaximized,
    });
  };
  onClose = () => {
    this.props.windowService.closeWindow();
  };
  onMaximize = () => {
    this.props.windowService.maximizeWindow();
  };
  onRestoreWindow = () => {
    this.props.windowService.maximizeWindow();
  };
  onLower = () => {
    this.props.windowService.lowerWindow();
  };
  generateMaxMinIcon = () => {
    let props = {
      "aria-label": "cropSquare",
      title: "Maximize",
      onClick: this.onMaximize,
      "data-testid": "min-max-button",
    };
    let icon = <CropSquareIcon fontSize="small" />;
    if (this.props.window.isMaximized) {
      props["aria-label"] = "restoreDown";
      props.title = "Restore Down";
      props.onClick = this.onRestoreWindow;
      icon = <FilterNoneIcon fontSize="small" />;
    }

    return (
      <ButtonGroupIconButton size="small" {...props}>
        {icon}
      </ButtonGroupIconButton>
    );
  };

  render() {
    return (
      <StyledTopBar data-testid="topbar">
        <StyledTitleBar>
          <StyledTitle>
            {this.props.isLoggedIn ? <Typography>Ducks</Typography> : null}
          </StyledTitle>
        </StyledTitleBar>
        <ButtonGroup
          color="default"
          variant="string"
          aria-label="text button group"
        >
          <ButtonGroupIconButton
            aria-label="remove"
            size="small"
            title="Minimize"
            onClick={this.onLower}
            data-testid="lower-button"
          >
            <RemoveIcon fontSize="small" />
          </ButtonGroupIconButton>
          {this.generateMaxMinIcon()}
          <ButtonGroupIconButton
            aria-label="clear"
            size="small"
            onClick={this.onClose}
            title="Close"
            data-testid="close-button"
          >
            <ClearIcon fontSize="small" />
          </ButtonGroupIconButton>
        </ButtonGroup>
      </StyledTopBar>
    );
  }
}
