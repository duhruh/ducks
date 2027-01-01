import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DeviceHubRoundedIcon from "@mui/icons-material/DeviceHubRounded";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import StarBorderRoundedIcon from "@mui/icons-material/StarBorderRounded";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import WorkspacesRoundedIcon from "@mui/icons-material/WorkspacesRounded";
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  IconButton,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import { getUserInitials } from "../data/avatarPresets";
import { DEMO_COMMUNITY_META } from "../data/demoData";
import { DECK_COLORS } from "../theme";
import type { OwnedGraph } from "../types/models";
import UserAvatar from "./UserAvatar";

export interface GraphCreatorSelection {
  key: string;
  name: string;
  photoUrl?: string;
}

export interface GraphListProps {
  graphs: OwnedGraph[];
  favoriteUuids?: string[];
  onFavorite?: (graph: OwnedGraph) => void;
  onLoadInEditor?: (graph: OwnedGraph) => void;
  onClone?: (graph: OwnedGraph) => void;
  onShare?: (graph: OwnedGraph) => void;
  onSelectCreator?: (creator: GraphCreatorSelection) => void;
}

const GraphList = ({
  graphs,
  favoriteUuids = [],
  onFavorite,
  onLoadInEditor,
  onClone,
  onShare,
  onSelectCreator,
}: GraphListProps) => {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          md: "repeat(2, minmax(0, 1fr))",
        },
        gap: 2,
      }}
    >
      {graphs.map((graph, i) => {
        const uuid = graph.uuid ?? "";
        const isFav = uuid !== "" && favoriteUuids.includes(uuid);
        const meta = uuid ? DEMO_COMMUNITY_META[uuid] : undefined;
        const authorLabel = graph.ownerUsername || graph.owner || "";
        const displayDescription = graph.description || meta?.description || "";
        const displayTags =
          graph.tags && graph.tags.length > 0 ? graph.tags : meta?.tags ?? [];
        const favCount = graph.favoriteCount ?? 0;
        const pluginNames = (graph.graph?.nodes ?? [])
          .filter((n) => n.instance?.name)
          .map((n) => n.instance!.name)
          .slice(0, 3);

        return (
          <Paper
            key={graph.uuid ?? i}
            sx={{
              p: 2.25,
              borderRadius: "14px",
              display: "flex",
              flexDirection: "column",
              gap: 1.25,
              backgroundColor: DECK_COLORS.panel,
              border: `1px solid ${DECK_COLORS.border}`,
              transition: "border-color 0.2s ease, transform 0.15s ease",
              "&:hover": {
                borderColor: "rgba(96, 165, 250, 0.38)",
              },
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6" noWrap sx={{ color: "#f8fafc" }}>
                  {graph.name || graph.graph?.id}
                </Typography>
                {authorLabel &&
                  (onSelectCreator ? (
                    <Tooltip title={`View chains by ${authorLabel}`}>
                      <ButtonBase
                        data-testid={`graph-author-button-${uuid || i}`}
                        onClick={() =>
                          onSelectCreator({
                            key: graph.owner || authorLabel,
                            name: authorLabel,
                            photoUrl: graph.ownerPhotoUrl,
                          })
                        }
                        sx={{
                          mt: 0.7,
                          px: 0.5,
                          py: 0.25,
                          ml: -0.5,
                          borderRadius: "8px",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.75,
                          transition: "background-color 0.15s ease",
                          "&:hover": {
                            backgroundColor: "rgba(96, 165, 250, 0.14)",
                          },
                        }}
                      >
                        <Box
                          data-testid={`graph-author-${uuid || i}`}
                          sx={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 0.75,
                          }}
                        >
                          <UserAvatar
                            photoURL={graph.ownerPhotoUrl}
                            initials={getUserInitials(authorLabel)}
                            size={22}
                            borderRadius="7px"
                          />
                          <Typography
                            variant="caption"
                            noWrap
                            sx={{ color: "#cbd5e1", fontWeight: 500 }}
                          >
                            by {authorLabel}
                          </Typography>
                        </Box>
                      </ButtonBase>
                    </Tooltip>
                  ) : (
                    <Box
                      data-testid={`graph-author-${uuid || i}`}
                      sx={{
                        mt: 0.7,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 0.75,
                      }}
                    >
                      <UserAvatar
                        photoURL={graph.ownerPhotoUrl}
                        initials={getUserInitials(authorLabel)}
                        size={22}
                        borderRadius="7px"
                      />
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ color: "#cbd5e1", fontWeight: 500 }}
                      >
                        by {authorLabel}
                      </Typography>
                    </Box>
                  ))}
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.4 }}>
                {onShare && uuid && (
                  <Tooltip title="Copy share link">
                    <IconButton
                      aria-label="copy share link"
                      size="small"
                      onClick={() => onShare(graph)}
                      data-testid={`share-graph-${uuid || i}`}
                      sx={{
                        color: "#94a3b8",
                        "&:hover": {
                          color: DECK_COLORS.blueLight,
                          backgroundColor: "rgba(41, 121, 255, 0.12)",
                        },
                      }}
                    >
                      <LinkRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {favCount > 0 && (
                  <Typography
                    variant="caption"
                    data-testid={`favorite-count-${uuid || i}`}
                    sx={{ color: isFav ? DECK_COLORS.yellowLight : "#94a3b8", fontWeight: 700 }}
                  >
                    {favCount}
                  </Typography>
                )}
                <Tooltip title={isFav ? "Remove Favorite" : "Favorite"}>
                  <IconButton
                    aria-label="favorite"
                    size="small"
                    onClick={() => onFavorite?.(graph)}
                    sx={{
                      color: isFav ? DECK_COLORS.yellow : "#64748b",
                      "&:hover": {
                        color: DECK_COLORS.yellowLight,
                        backgroundColor: "rgba(255, 212, 59, 0.12)",
                      },
                    }}
                  >
                    {isFav ? <StarRoundedIcon /> : <StarBorderRoundedIcon />}
                  </IconButton>
                </Tooltip>
              </Box>
            </Box>

            {displayDescription && (
              <Typography
                variant="body2"
                sx={{ color: "#94a3b8", lineHeight: 1.5 }}
              >
                {displayDescription}
              </Typography>
            )}

            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
              <Tooltip title="Nodes">
                <Chip
                  size="small"
                  icon={
                    <WorkspacesRoundedIcon sx={{ fontSize: "14px !important" }} />
                  }
                  label={graph.graph?.nodes?.length ?? 0}
                  variant="outlined"
                  sx={{ height: "23px", fontSize: "0.68rem" }}
                />
              </Tooltip>
              <Tooltip title="Connections">
                <Chip
                  size="small"
                  icon={
                    <DeviceHubRoundedIcon sx={{ fontSize: "14px !important" }} />
                  }
                  label={graph.graph?.connections?.length ?? 0}
                  variant="outlined"
                  sx={{ height: "23px", fontSize: "0.68rem" }}
                />
              </Tooltip>
              {displayTags.map((tag) => (
                <Chip
                  key={tag}
                  size="small"
                  label={tag}
                  sx={{
                    height: "23px",
                    fontSize: "0.66rem",
                    backgroundColor: "rgba(255, 212, 59, 0.1)",
                    color: DECK_COLORS.yellowLight,
                    border: "1px solid rgba(255, 212, 59, 0.25)",
                  }}
                />
              ))}
            </Box>

            {pluginNames.length > 0 && (
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
                {pluginNames.map((name, idx) => (
                  <Chip
                    key={`${name}-${idx}`}
                    size="small"
                    label={name}
                    sx={{
                      height: "21px",
                      fontSize: "0.65rem",
                      backgroundColor: "rgba(41, 121, 255, 0.12)",
                      color: "#93c5fd",
                      border: "1px solid rgba(96, 165, 250, 0.2)",
                    }}
                  />
                ))}
              </Box>
            )}

            <Box
              sx={{
                mt: "auto",
                pt: 1.25,
                borderTop: `1px solid ${DECK_COLORS.border}`,
                display: "flex",
                justifyContent: "flex-end",
                gap: 1,
              }}
            >
              {onClone && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<ContentCopyRoundedIcon sx={{ fontSize: 14 }} />}
                  onClick={() => onClone(graph)}
                  data-testid={`clone-graph-${uuid || i}`}
                  sx={{
                    borderColor: DECK_COLORS.borderStrong,
                    color: "#cbd5e1",
                    "&:hover": {
                      borderColor: DECK_COLORS.yellow,
                      color: DECK_COLORS.yellowLight,
                      backgroundColor: "rgba(255, 212, 59, 0.08)",
                    },
                  }}
                >
                  Clone
                </Button>
              )}
              <Button
                size="small"
                variant="outlined"
                startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => onLoadInEditor?.(graph)}
                sx={{
                  borderColor: "rgba(96, 165, 250, 0.3)",
                  color: "#bfdbfe",
                  "&:hover": {
                    borderColor: DECK_COLORS.blueLight,
                    backgroundColor: "rgba(41, 121, 255, 0.14)",
                  },
                }}
              >
                Load in Editor
              </Button>
            </Box>
          </Paper>
        );
      })}
    </Box>
  );
};

export default GraphList;
