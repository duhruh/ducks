import EqualizerRoundedIcon from "@mui/icons-material/EqualizerRounded";
import ExploreRoundedIcon from "@mui/icons-material/ExploreRounded";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import HubRoundedIcon from "@mui/icons-material/HubRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";
import SlidersIcon from "@mui/icons-material/TuneRounded";
import TuneRoundedIcon from "@mui/icons-material/SettingsRounded";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { styled } from "@mui/material/styles";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { isCloudAccountsEnabled } from "../config/features";
import { DECK_COLORS } from "../theme";
import UserAvatar from "./UserAvatar";

const StyledSideBar = styled(Box)({
  backgroundColor: DECK_COLORS.shell,
  width: "78px",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  paddingTop: "10px",
  paddingBottom: "12px",
  gap: "6px",
});

const NavRailButton = styled(ButtonBase)<{ component?: typeof NavLink; to?: string }>({
  position: "relative",
  width: "62px",
  minHeight: "52px",
  padding: "6px 4px",
  borderRadius: "12px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "3px",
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
      left: "-8px",
      top: "50%",
      transform: "translateY(-50%)",
      width: "3px",
      height: "24px",
      borderRadius: "0 4px 4px 0",
      backgroundColor: DECK_COLORS.yellow,
      boxShadow: "0 0 8px rgba(255, 212, 59, 0.78)",
    },
  },
});

interface NavEntry {
  to: string;
  label: string;
  shortLabel: string;
  ariaLabel: string;
  icon: ReactNode;
}

const PRIMARY_ITEMS: NavEntry[] = [
  {
    to: "/dashboard",
    label: "Audio Decks",
    shortLabel: "Home",
    ariaLabel: "list",
    icon: <EqualizerRoundedIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/mixer",
    label: "Studio Mixer",
    shortLabel: "Mixer",
    ariaLabel: "mixer",
    icon: <SlidersIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/graph",
    label: "Graph Editor",
    shortLabel: "Patch",
    ariaLabel: "create",
    icon: <HubRoundedIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/soundboard",
    label: "Soundboard",
    shortLabel: "Sounds",
    ariaLabel: "soundBoard",
    icon: <GridViewRoundedIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/plugins",
    label: "Plugin Store",
    shortLabel: "Plugins",
    ariaLabel: "plugins",
    icon: <ExtensionRoundedIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/search",
    label: "Discover",
    shortLabel: "Discover",
    ariaLabel: "search",
    icon: <ExploreRoundedIcon sx={{ fontSize: 20 }} />,
  },
];

const SECONDARY_ITEMS: NavEntry[] = [
  {
    to: "/account",
    label: "Account",
    shortLabel: "Account",
    ariaLabel: "account",
    icon: <PersonRoundedIcon sx={{ fontSize: 20 }} />,
  },
  {
    to: "/settings/audio",
    label: "Settings",
    shortLabel: "Settings",
    ariaLabel: "settings",
    icon: <TuneRoundedIcon sx={{ fontSize: 20 }} />,
  },
];

export interface SideBarProps {
  isRunning: boolean;
  isDemo?: boolean;
  cloudAccountsEnabled?: boolean;
  userPhotoURL?: string;
  userInitials?: string;
}

const SideBar = ({
  isRunning,
  isDemo = false,
  cloudAccountsEnabled = isCloudAccountsEnabled(),
  userPhotoURL,
  userInitials,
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
            >
              {item.icon}
              <Typography
                component="span"
                sx={{
                  fontSize: "0.62rem",
                  fontWeight: 700,
                  lineHeight: 1.05,
                  letterSpacing: "0.01em",
                }}
              >
                {item.shortLabel}
              </Typography>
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
            >
              {item.to === "/account" && userPhotoURL ? (
                <UserAvatar
                  testId="sidebar-account-avatar"
                  photoURL={userPhotoURL}
                  initials={userInitials || "DU"}
                  size={22}
                  borderRadius="7px"
                />
              ) : (
                item.icon
              )}
              <Typography
                component="span"
                sx={{
                  fontSize: "0.62rem",
                  fontWeight: 700,
                  lineHeight: 1.05,
                  letterSpacing: "0.01em",
                }}
              >
                {item.shortLabel}
              </Typography>
            </NavRailButton>
          </Tooltip>
        ))}
      </Box>
    </StyledSideBar>
  );
};

export default SideBar;
