import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import HeadphonesIcon from "@mui/icons-material/Headphones";
import PlaylistPlayIcon from "@mui/icons-material/PlaylistPlay";
import SearchIcon from "@mui/icons-material/Search";
// import Grid from "@mui/material/Grid";
// import { withTheme } from "@mui/styles";
import SettingsIcon from "@mui/icons-material/Settings";
import Box from "@mui/material/Box";
import ButtonGroup from "@mui/material/ButtonGroup";
import IconButton from "@mui/material/IconButton";
import { styled } from "@mui/material/styles";
import { Component } from "react";
// import { styled } from "@mui/system";
import { NavLink } from "react-router-dom";
import { ReactComponent as DuckSvg } from "./ducksStroke.svg";

function ButtonGroupIconButton(props) {
  // intercept props only implemented by `Button`
  const { disableElevation, fullWidth, variant, ...iconButtonProps } = props;
  return <ActiveStyle {...iconButtonProps} />;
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
    borderLeft: "2px solid " + theme.palette.common.white,
    paddingLeft: "10px",
  },
}));
//https://github.com/mui-org/material-ui/issues/25925
const StyledDucksLogo = styled(DuckSvg, {
  shouldForwardProp: (prop) => prop !== "active",
})(({ theme, active }) => ({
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

class SideBar extends Component {
  render() {
    return (
      <StyledSideBar data-testid="sidebar">
        <Box
          title={this.props.isRunning ? "Engine Running" : "Engine Stopped"}
          sx={{
            display: "flex",
            flexGrow: 1,
            justifyContent: "center",
            padding: "5px",
            marginTop: "-23px",
          }}
        >
          <StyledDucksLogo active={this.props.isRunning} />
        </Box>
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <Box sx={{}}>
            <ButtonGroup
              color="default"
              variant="string"
              orientation="vertical"
              aria-label="outlined primary button group"
            >
              <ButtonGroupIconButton
                aria-label="create"
                size="large"
                title="Create"
                component={NavLink}
                to="/graph"
                // onClick={this.onLower}
              >
                <GraphicEqIcon fontSize="large" />
              </ButtonGroupIconButton>

              <ButtonGroupIconButton
                aria-label="list"
                size="large"
                title="List"
                component={NavLink}
                to="/dashboard"
                // onClick={this.onLower}
              >
                <PlaylistPlayIcon fontSize="large" />
              </ButtonGroupIconButton>

              <ButtonGroupIconButton
                aria-label="soundBoard"
                size="large"
                title="Soundboard"
                component={NavLink}
                to="/soundboard"
                // onClick={this.onLower}
              >
                <HeadphonesIcon fontSize="large" />
              </ButtonGroupIconButton>

              <ButtonGroupIconButton
                aria-label="search"
                size="large"
                title="Search"
                component={NavLink}
                to="/search"
                // onClick={this.onLower}
              >
                <SearchIcon fontSize="large" />
              </ButtonGroupIconButton>
            </ButtonGroup>
          </Box>
          <Box sx={{ marginTop: "auto" }}>
            <ButtonGroup
              color="default"
              variant="string"
              orientation="vertical"
              aria-label="outlined primary button group"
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
                // onClick={this.onLower}
              >
                <SettingsIcon fontSize="large" />
              </ButtonGroupIconButton>
            </ButtonGroup>
          </Box>
        </Box>
      </StyledSideBar>
    );
  }
}

export default SideBar;
