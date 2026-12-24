import EqualizerRoundedIcon from "@mui/icons-material/EqualizerRounded";
import ExploreRoundedIcon from "@mui/icons-material/ExploreRounded";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import HubRoundedIcon from "@mui/icons-material/HubRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { styled } from "@mui/material/styles";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { isCloudAccountsEnabled } from "../config/features";
import { DECK_COLORS } from "../theme";

const StyledSideBar = styled(Box)({
  backgroundColor: DECK_COLORS.shell,
  width: "68px",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  paddingTop: "12px",
  paddingBottom: "14px",
  gap: "6px",
});

const NavRailButton = styled(IconButton)<{ component?: typeof NavLink; to?: string }>({
  position: "relative",
  width: "44px",
  height: "44px",
  borderRadius: "12px",
  color: "#8b9bb4",
  transition:
    "background-color 0.18s ease, color 0.18s ease, box-shadow 0.18s ease, transform 0.12s ease",
  "&:hover": {
    backgroundColor: "rgba(148, 163, 184, 0.1)",
    color: "#e2e8f0",
  },
  "&.active": {
    background: `linear-gradient(135deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueDark} 100%)`,
    color: "#ffffff",
    boxShadow: "0 4px 16px rgba(41, 121, 255, 0.42)",
    "&::before": {
      content: '""',
      position: "absolute",
      left: "-12px",
      top: "50%",
      transform: "translateY(-50%)",
      width: "3px",
      height: "22px",
      borderRadius: "0 4px 4px 0",
      backgroundColor: DECK_COLORS.yellow,
      boxShadow: "0 0 8px rgba(255, 212, 59, 0.78)",
    },
  },
});

interface NavEntry {
  to: string;
  label: string;
  ariaLabel: string;
  icon: ReactNode;
}

const PRIMARY_ITEMS: NavEntry[] = [
  {
    to: "/dashboard",
    label: "Decks",
    ariaLabel: "list",
    icon: <EqualizerRoundedIcon sx={{ fontSize: 22 }} />,
  },
  {
    to: "/graph",
    label: "Graph Editor",
    ariaLabel: "create",
    icon: <HubRoundedIcon sx={{ fontSize: 22 }} />,
  },
  {
    to: "/soundboard",
    label: "Soundboard",
    ariaLabel: "soundBoard",
    icon: <GridViewRoundedIcon sx={{ fontSize: 22 }} />,
  },
  {
    to: "/plugins",
    label: "Plugin Store",
    ariaLabel: "plugins",
    icon: <ExtensionRoundedIcon sx={{ fontSize: 22 }} />,
  },
  {
    to: "/search",
    label: "Discover",
    ariaLabel: "search",
    icon: <ExploreRoundedIcon sx={{ fontSize: 22 }} />,
  },
];

const SECONDARY_ITEMS: NavEntry[] = [
  {
    to: "/account",
    label: "Account",
    ariaLabel: "account",
    icon: <PersonRoundedIcon sx={{ fontSize: 22 }} />,
  },
  {
    to: "/settings/ducks",
    label: "Settings",
    ariaLabel: "settings",
    icon: <TuneRoundedIcon sx={{ fontSize: 22 }} />,
  },
];

export interface SideBarProps {
  isRunning: boolean;
  isDemo?: boolean;
  cloudAccountsEnabled?: boolean;
}

const SideBar = ({
  isRunning,
  isDemo = false,
  cloudAccountsEnabled = isCloudAccountsEnabled(),
}: SideBarProps) => {
  const primaryItems = cloudAccountsEnabled
    ? PRIMARY_ITEMS
    : PRIMARY_ITEMS.filter((item) => item.to !== "/search");
  const secondaryItems = cloudAccountsEnabled
    ? SECONDARY_ITEMS
    : SECONDARY_ITEMS.filter((item) => item.to !== "/account");

  return (
    <StyledSideBar
      data-testid="sidebar"
      data-engine-active={
        isRunning || (cloudAccountsEnabled && isDemo) ? "true" : "false"
      }
    >
      <Box
        component="nav"
        aria-label="Primary navigation"
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "8px",
        }}
      >
        {primaryItems.map((item) => (
          <Tooltip key={item.to} title={item.label} placement="right" arrow>
            <NavRailButton
              component={NavLink}
              to={item.to}
              aria-label={item.ariaLabel}
              size="medium"
            >
              {item.icon}
            </NavRailButton>
          </Tooltip>
        ))}
      </Box>

      <Box
        component="nav"
        aria-label="Account and settings"
        sx={{
          marginTop: "auto",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "8px",
        }}
      >
        {secondaryItems.map((item) => (
          <Tooltip key={item.to} title={item.label} placement="right" arrow>
            <NavRailButton
              component={NavLink}
              to={item.to}
              aria-label={item.ariaLabel}
              size="medium"
            >
              {item.icon}
            </NavRailButton>
          </Tooltip>
        ))}
      </Box>
    </StyledSideBar>
  );
};

export default SideBar;
