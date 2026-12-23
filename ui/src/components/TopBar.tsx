import ClearIcon from "@mui/icons-material/Clear";
import CropSquareIcon from "@mui/icons-material/CropSquare";
import FilterNoneIcon from "@mui/icons-material/FilterNone";
import RemoveIcon from "@mui/icons-material/Remove";
import { Typography } from "@mui/material";
import Box from "@mui/material/Box";
import ButtonGroup from "@mui/material/ButtonGroup";
import { styled } from "@mui/material/styles";
import { shallowEqual, useSelector } from "react-redux";
import {
  closeWindow,
  lowerWindow,
  windowMaximize,
} from "../reducers/window";
import { selectAuth, selectWindow, useAppDispatch } from "../store/hooks";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const StyledTopBar = styled(Box)(({ theme }) => ({
  height: "30px",
  backgroundColor: theme.palette.primary.main,
  display: "flex",
  flexDirection: "row",
  width: "100%",
}));

const StyledTitleBar = styled(Box)(() => ({
  ["WebkitAppRegion" as string]: "drag",
  width: "100%",
  alignItems: "center",
  flexDirection: "row",
  textAlign: "center",
}));

const StyledTitle = styled(Box)({
  display: "flex",
  height: "100%",
  padding: 0,
  margin: 0,
  alignItems: "center",
  justifyContent: "center",
});

const TopBar = () => {
  const win = useSelector(selectWindow, shallowEqual);
  const auth = useSelector(selectAuth, shallowEqual);
  const dispatch = useAppDispatch();

  return (
    <StyledTopBar data-testid="topbar">
      <StyledTitleBar>
        <StyledTitle>
          {auth.isLoggedIn ? <Typography>Ducks</Typography> : null}
        </StyledTitle>
      </StyledTitleBar>
      <ButtonGroup aria-label="Window controls">
        <ButtonGroupIconButton
          aria-label="remove"
          size="small"
          title="Minimize"
          onClick={() => dispatch(lowerWindow())}
          data-testid="lower-button"
        >
          <RemoveIcon fontSize="small" />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          size="small"
          aria-label={win.isMaximized ? "restoreDown" : "cropSquare"}
          title={win.isMaximized ? "Restore Down" : "Maximize"}
          onClick={() => dispatch(windowMaximize())}
          data-testid="min-max-button"
        >
          {win.isMaximized ? (
            <FilterNoneIcon fontSize="small" />
          ) : (
            <CropSquareIcon fontSize="small" />
          )}
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          aria-label="clear"
          size="small"
          onClick={() => dispatch(closeWindow())}
          title="Close"
          data-testid="close-button"
        >
          <ClearIcon fontSize="small" />
        </ButtonGroupIconButton>
      </ButtonGroup>
    </StyledTopBar>
  );
};

export default TopBar;
