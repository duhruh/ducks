import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import HeadphonesIcon from "@mui/icons-material/Headphones";
import PlaylistPlayIcon from "@mui/icons-material/PlaylistPlay";
import SearchIcon from "@mui/icons-material/Search";
import SettingsIcon from "@mui/icons-material/Settings";
import Box from "@mui/material/Box";
import ButtonGroup from "@mui/material/ButtonGroup";
import IconButton, { type IconButtonProps } from "@mui/material/IconButton";
import { styled } from "@mui/material/styles";
import { NavLink, type NavLinkProps } from "react-router-dom";
import DuckSvg from "./ducksStroke.svg?react";

type NavIconButtonProps = IconButtonProps &
  Partial<NavLinkProps> & {
    component?: typeof NavLink;
    disableElevation?: boolean;
    fullWidth?: boolean;
    variant?: string;
  };

function ButtonGroupIconButton(props: NavIconButtonProps) {
  const {
    disableElevation: _d,
    fullWidth: _f,
    variant: _v,
    ...iconButtonProps
  } = props;
  void _d;
  void _f;
  void _v;
  return <ActiveStyle {...(iconButtonProps as IconButtonProps)} />;
}

const StyledSideBar = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.primary.main,
  height: "100%",
  display: "flex",
  flexGrow: 1,
  flexDirection: "column",
}));

const ActiveStyle = styled(IconButton)(({ theme }) => ({
  "&.active": {
    borderRadius: 0,
    borderLeft: `2px solid ${theme.palette.common.white}`,
    paddingLeft: "10px",
  },
}));

const StyledDucksLogo = styled(DuckSvg, {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active?: boolean }>(({ theme, active }) => ({
  overflow: "visible",
  height: "30px",
  ".duck": {
    stroke: active ? theme.palette.warning.light : theme.palette.action.active,
  },
  filter: active ? "drop-shadow(0px 0px 2px rgba(255,235,59,0.43))" : "",
  ".duck-body,.duck-wing": {
    strokeWidth: "33px",
  },
  ".duck-eye": {
    fill: active ? theme.palette.warning.light : theme.palette.action.active,
    strokeWidth: "0",
  },
}));

export interface SideBarProps {
  isRunning: boolean;
}

const SideBar = ({ isRunning }: SideBarProps) => {
  return (
    <StyledSideBar data-testid="sidebar">
      <Box
        title={isRunning ? "Engine Running" : "Engine Stopped"}
        sx={{
          display: "flex",
          justifyContent: "center",
          padding: "5px",
          marginTop: "-23px",
        }}
      >
        <StyledDucksLogo active={isRunning} />
      </Box>
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <Box>
          <ButtonGroup
            orientation="vertical"
            aria-label="Primary navigation"
          >
            <ButtonGroupIconButton
              aria-label="create"
              size="large"
              title="Create"
              component={NavLink}
              to="/graph"
            >
              <GraphicEqIcon fontSize="large" />
            </ButtonGroupIconButton>

            <ButtonGroupIconButton
              aria-label="list"
              size="large"
              title="List"
              component={NavLink}
              to="/dashboard"
            >
              <PlaylistPlayIcon fontSize="large" />
            </ButtonGroupIconButton>

            <ButtonGroupIconButton
              aria-label="soundBoard"
              size="large"
              title="Soundboard"
              component={NavLink}
              to="/soundboard"
            >
              <HeadphonesIcon fontSize="large" />
            </ButtonGroupIconButton>

            <ButtonGroupIconButton
              aria-label="search"
              size="large"
              title="Search"
              component={NavLink}
              to="/search"
            >
              <SearchIcon fontSize="large" />
            </ButtonGroupIconButton>
          </ButtonGroup>
        </Box>
        <Box sx={{ marginTop: "auto" }}>
          <ButtonGroup
            orientation="vertical"
            aria-label="Account and settings"
          >
            <ButtonGroupIconButton
              aria-label="account"
              size="large"
              title="Account"
              component={NavLink}
              to="/account"
            >
              <AccountCircleIcon fontSize="large" />
            </ButtonGroupIconButton>
            <ButtonGroupIconButton
              aria-label="settings"
              size="large"
              title="Settings"
              component={NavLink}
              to="/settings/ducks"
            >
              <SettingsIcon fontSize="large" />
            </ButtonGroupIconButton>
          </ButtonGroup>
        </Box>
      </Box>
    </StyledSideBar>
  );
};

export default SideBar;
