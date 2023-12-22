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


import {
  closeWindow,
  windowMaximize,
  lowerWindow,
} from "../reducers/window";

import { useAppDispatch, selectAuth, selectWindow } from "../store/hooks";
import { shallowEqual, useSelector } from "react-redux";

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

const TopBar = () => {
  const window = useSelector(selectWindow, shallowEqual);
  const auth = useSelector(selectAuth, shallowEqual)
  const dispatch = useAppDispatch();

  const onClose = () => {
    dispatch(closeWindow());
  };
  const onMaximize = () => {
    dispatch(windowMaximize());
  };
  const onRestoreWindow = () => {
    dispatch(windowMaximize());
  };
  const onLower = () => {
    dispatch(lowerWindow());
  };
  const generateMaxMinIcon = () => {
    let props = {
      "aria-label": "cropSquare",
      title: "Maximize",
      onClick: onMaximize,
      "data-testid": "min-max-button",
    };
    let icon = <CropSquareIcon fontSize="small" />;
    if (window.isMaximized) {
      props["aria-label"] = "restoreDown";
      props.title = "Restore Down";
      props.onClick = onRestoreWindow;
      icon = <FilterNoneIcon fontSize="small" />;
    }

    return (
      <ButtonGroupIconButton size="small" {...props}>
        {icon}
      </ButtonGroupIconButton>
    );
  };

  return (
    <StyledTopBar data-testid="topbar">
      <StyledTitleBar>
        <StyledTitle>
          {auth.isLoggedIn ? <Typography>Ducks</Typography> : null}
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
          onClick={onLower}
          data-testid="lower-button"
        >
          <RemoveIcon fontSize="small" />
        </ButtonGroupIconButton>
        {generateMaxMinIcon()}
        <ButtonGroupIconButton
          aria-label="clear"
          size="small"
          onClick={onClose}
          title="Close"
          data-testid="close-button"
        >
          <ClearIcon fontSize="small" />
        </ButtonGroupIconButton>
      </ButtonGroup>
    </StyledTopBar>
  );
}

export default TopBar;