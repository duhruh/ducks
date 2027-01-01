import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import SortRoundedIcon from "@mui/icons-material/SortRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate, useSearchParams } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import GraphList, { type GraphCreatorSelection } from "../components/GraphList";
import UserAvatar from "../components/UserAvatar";
import { getUserInitials } from "../data/avatarPresets";
import { DEMO_COMMUNITY_META } from "../data/demoData";
import { logoutUser } from "../reducers/auth";
import { upsertSavedGraph } from "../reducers/dashboard";
import { setEditGraph, setOwnedGraph } from "../reducers/graph";
import {
  fetchFavoriteGraphs,
  listSearchGraphs,
  toggleFavoriteSearchGraph,
  toggleFavoriteUuid,
} from "../reducers/search";
import { selectAuth, selectSearch, useAppDispatch } from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { OwnedGraph } from "../types/models";
import {
  buildChainShareWebUrl,
  buildCreatorProfileWebUrl,
} from "../utils/deepLinks";

const FILTER_CHIPS = ["All", "Favorites", "My Published", "Vocal", "Synth", "Mastering"] as const;
type FilterChip = (typeof FILTER_CHIPS)[number];
type SortOption = "newest" | "favorites" | "name";

const Search = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const search = useSelector(selectSearch, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const creatorParam = (searchParams.get("creator") ?? "").trim();

  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterChip>("All");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [selectedCreator, setSelectedCreator] =
    useState<GraphCreatorSelection | null>(() =>
      creatorParam ? { key: creatorParam, name: creatorParam } : null
    );
  const [actionMessage, setActionMessage] = useState<{
    severity: "success" | "error";
    text: string;
    showOpenDecks?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!creatorParam) {
      return;
    }
    setSelectedCreator((prev) => {
      if (prev && (prev.key === creatorParam || prev.name === creatorParam)) {
        return prev;
      }
      return { key: creatorParam, name: creatorParam };
    });
  }, [creatorParam]);

  useEffect(() => {
    if (auth.isOffline) {
      return;
    }
    void dispatch(listSearchGraphs({ page: 0, append: false }));
    void dispatch(fetchFavoriteGraphs());
  }, [auth.isOffline, dispatch]);

  const creatorSummary = useMemo(() => {
    if (!selectedCreator) {
      return null;
    }
    const needle = selectedCreator.key.toLowerCase();
    const nameNeedle = selectedCreator.name.toLowerCase();
    const matching = search.graphs.filter((g) => {
      const owner = (g.owner ?? "").toLowerCase();
      const username = (g.ownerUsername ?? "").toLowerCase();
      return (
        owner === needle ||
        username === needle ||
        owner === nameNeedle ||
        username === nameNeedle
      );
    });
    const totalFavorites = matching.reduce(
      (sum, g) => sum + (g.favoriteCount ?? 0),
      0
    );
    const resolvedName =
      matching.find((g) => g.ownerUsername)?.ownerUsername ||
      selectedCreator.name;
    const resolvedPhoto =
      selectedCreator.photoUrl ||
      matching.find((g) => g.ownerPhotoUrl)?.ownerPhotoUrl;
    const resolvedOwnerUuid = matching.find((g) => g.owner)?.owner;
    return {
      uuid: resolvedOwnerUuid,
      name: resolvedName,
      photoUrl: resolvedPhoto,
      count: matching.length,
      totalFavorites,
    };
  }, [selectedCreator, search.graphs]);

  const filteredGraphs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = search.graphs.filter((graph) => {
      const uuid = graph.uuid ?? "";
      const meta = uuid ? DEMO_COMMUNITY_META[uuid] : undefined;

      if (selectedCreator) {
        const needle = selectedCreator.key.toLowerCase();
        const nameNeedle = selectedCreator.name.toLowerCase();
        const owner = (graph.owner ?? "").toLowerCase();
        const username = (graph.ownerUsername ?? "").toLowerCase();
        if (
          owner !== needle &&
          username !== needle &&
          owner !== nameNeedle &&
          username !== nameNeedle
        ) {
          return false;
        }
      }

      if (activeFilter === "Favorites" && !search.favoriteUuids.includes(uuid)) {
        return false;
      }
      if (activeFilter === "My Published") {
        const matchesUuid = Boolean(
          auth.user.uuid && graph.owner === auth.user.uuid
        );
        const matchesName = Boolean(
          auth.user.username && graph.ownerUsername === auth.user.username
        );
        if (!matchesUuid && !matchesName) {
          return false;
        }
      }
      if (
        activeFilter !== "All" &&
        activeFilter !== "Favorites" &&
        activeFilter !== "My Published"
      ) {
        const needle = activeFilter.toLowerCase();
        const matchesGraphTags = (graph.tags ?? []).some((t) =>
          t.toLowerCase().includes(needle)
        );
        const matchesMeta = meta?.tags.some((t) => t.toLowerCase().includes(needle));
        const matchesName = (graph.name ?? "").toLowerCase().includes(needle);
        if (!matchesGraphTags && !matchesMeta && !matchesName) {
          return false;
        }
      }

      if (!q) return true;
      return (
        (graph.name ?? "").toLowerCase().includes(q) ||
        (graph.ownerUsername ?? "").toLowerCase().includes(q) ||
        (graph.owner ?? "").toLowerCase().includes(q) ||
        (graph.description ?? "").toLowerCase().includes(q) ||
        (graph.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        (meta?.description ?? "").toLowerCase().includes(q) ||
        (meta?.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        (graph.graph?.nodes ?? []).some((n) =>
          (n.instance?.name ?? "").toLowerCase().includes(q)
        )
      );
    });

    const sorted = [...filtered];
    if (sortBy === "favorites") {
      sorted.sort((a, b) => {
        const diff = (b.favoriteCount ?? 0) - (a.favoriteCount ?? 0);
        if (diff !== 0) return diff;
        return (a.name || a.graph?.id || "").localeCompare(
          b.name || b.graph?.id || ""
        );
      });
    } else if (sortBy === "name") {
      sorted.sort((a, b) =>
        (a.name || a.graph?.id || "").localeCompare(b.name || b.graph?.id || "")
      );
    } else {
      sorted.sort((a, b) => {
        const timeA = a.createdAt ? Date.parse(a.createdAt) : 0;
        const timeB = b.createdAt ? Date.parse(b.createdAt) : 0;
        if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
          return timeB - timeA;
        }
        return 0;
      });
    }

    return sorted;
  }, [
    search.graphs,
    search.favoriteUuids,
    query,
    activeFilter,
    sortBy,
    selectedCreator,
    auth.user.uuid,
    auth.user.username,
  ]);

  const handleSelectCreator = (creator: GraphCreatorSelection) => {
    setSelectedCreator(creator);
    const next = new URLSearchParams(searchParams);
    next.set("creator", creator.name);
    setSearchParams(next, { replace: true });
  };

  const handleClearCreator = () => {
    setSelectedCreator(null);
    if (searchParams.has("creator")) {
      const next = new URLSearchParams(searchParams);
      next.delete("creator");
      setSearchParams(next, { replace: true });
    }
  };

  const handleFavorite = (graph: OwnedGraph) => {
    if (!graph.uuid) return;
    if (auth.isDemo) {
      dispatch(toggleFavoriteUuid(graph.uuid));
      return;
    }
    void dispatch(toggleFavoriteSearchGraph(graph.uuid));
  };

  const handleLoadInEditor = (graph: OwnedGraph) => {
    dispatch(setEditGraph(protoToGraph(graph.graph)));
    dispatch(setOwnedGraph(graph));
    navigate("/graph");
  };

  const handleCloneGraph = (graph: OwnedGraph) => {
    const baseName = (graph.name || graph.graph?.id || "chain").trim();
    const copyName = `${baseName} (Copy)`;
    const clonedProto = {
      ...graph.graph,
      id: copyName,
    };
    dispatch(upsertSavedGraph(clonedProto));
    setActionMessage({
      severity: "success",
      text: `Cloned "${baseName}" to your saved chains as "${copyName}".`,
      showOpenDecks: true,
    });
  };

  const handleShareGraph = async (graph: OwnedGraph) => {
    if (!graph.uuid) return;
    const shareUrl = buildChainShareWebUrl(graph.uuid);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setActionMessage({
        severity: "success",
        text: `Share link copied for "${graph.name || graph.graph?.id || "chain"}".`,
      });
    } catch {
      setActionMessage({
        severity: "error",
        text: `Could not copy link automatically. Share URL: ${shareUrl}`,
      });
    }
  };

  const handleCopyCreatorLink = async () => {
    if (!creatorSummary) return;
    const profileUrl = buildCreatorProfileWebUrl({
      uuid: creatorSummary.uuid,
      username: creatorSummary.name,
    });
    try {
      await navigator.clipboard.writeText(profileUrl);
      setActionMessage({
        severity: "success",
        text: `Creator profile link copied for "${creatorSummary.name}".`,
      });
    } catch {
      setActionMessage({
        severity: "error",
        text: `Could not copy link automatically. Profile URL: ${profileUrl}`,
      });
    }
  };

  const handleLoadMore = () => {
    if (search.isLoadingMore || !search.hasMore) return;
    void dispatch(listSearchGraphs({ page: search.page + 1, append: true }));
  };

  if (auth.isOffline && !auth.isDemo) {
    return (
      <Box sx={{ p: { xs: 2, md: 3 } }} data-testid="search-offline">
        <Typography variant="h4" sx={{ color: "#f8fafc", mb: 2 }}>
          Discover Chains
        </Typography>
        <Paper
          sx={{
            p: 4,
            borderRadius: "16px",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 2,
            background:
              "linear-gradient(135deg, rgba(41, 121, 255, 0.14) 0%, rgba(24, 35, 58, 0.92) 70%)",
          }}
        >
          <Typography variant="h6" sx={{ color: "#f8fafc" }}>
            You are in Local / Offline Mode
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: "520px" }}>
            Sign in to browse and share live community audio graphs.
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.25 }}>
            <Button variant="outlined" onClick={() => dispatch(logoutUser())}>
              Sign In
            </Button>
          </Box>
        </Paper>
      </Box>
    );
  }

  return (
    <Box
      className="Search"
      sx={{
        p: { xs: 2, md: 3 },
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 2,
        }}
      >
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Typography variant="h4" sx={{ color: "#f8fafc" }}>
              Discover Chains
            </Typography>
            {auth.isDemo && (
              <Chip
                size="small"
                label="Curated Demo Library"
                sx={{
                  height: "22px",
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  backgroundColor: "rgba(255, 212, 59, 0.14)",
                  color: DECK_COLORS.yellowLight,
                  border: "1px solid rgba(255, 212, 59, 0.35)",
                }}
              />
            )}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
            Load ready-made VST routing chains directly into your graph editor.
          </Typography>
        </Box>

        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1.25,
            width: { xs: "100%", sm: "auto" },
          }}
        >
          <TextField
            size="small"
            placeholder="Search chains, creators, plugins..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 18, color: "#64748b" }} />
                </InputAdornment>
              ),
            }}
            sx={{ width: { xs: "100%", sm: "260px" } }}
          />
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              inputProps={{ "data-testid": "discover-sort-select" }}
              startAdornment={
                <InputAdornment position="start">
                  <SortRoundedIcon sx={{ fontSize: 18, color: "#64748b" }} />
                </InputAdornment>
              }
              aria-label="Sort chains"
            >
              <MenuItem value="newest">Newest</MenuItem>
              <MenuItem value="favorites">Most Favorited</MenuItem>
              <MenuItem value="name">Name (A-Z)</MenuItem>
            </Select>
          </FormControl>
        </Box>
      </Box>

      {selectedCreator && creatorSummary && (
        <Paper
          data-testid="discover-creator-banner"
          sx={{
            p: 2,
            borderRadius: "14px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
            background:
              "linear-gradient(135deg, rgba(41, 121, 255, 0.16) 0%, rgba(24, 35, 58, 0.94) 70%)",
            border: `1px solid ${DECK_COLORS.borderStrong}`,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <UserAvatar
              photoURL={creatorSummary.photoUrl}
              initials={getUserInitials(creatorSummary.name)}
              size={44}
              borderRadius="12px"
              border="1px solid rgba(96, 165, 250, 0.45)"
            />
            <Box>
              <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                {creatorSummary.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {creatorSummary.count}{" "}
                {creatorSummary.count === 1 ? "published chain" : "published chains"} ·{" "}
                {creatorSummary.totalFavorites}{" "}
                {creatorSummary.totalFavorites === 1 ? "favorite" : "favorites"}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<LinkRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => void handleCopyCreatorLink()}
              data-testid="discover-copy-creator-link"
            >
              Copy Profile Link
            </Button>
            <Button
              size="small"
              variant="outlined"
              startIcon={<CloseRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleClearCreator}
              data-testid="discover-clear-creator"
            >
              Clear Filter
            </Button>
          </Box>
        </Paper>
      )}

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        {FILTER_CHIPS.filter((chip) => chip !== "My Published" || !auth.isOffline).map((chip) => {
          const active = activeFilter === chip;
          return (
            <Chip
              key={chip}
              label={
                chip === "Favorites"
                  ? `${chip} (${search.favoriteUuids.length})`
                  : chip
              }
              clickable
              onClick={() => setActiveFilter(chip)}
              sx={{
                fontWeight: 600,
                backgroundColor: active
                  ? DECK_COLORS.blue
                  : "rgba(148, 163, 184, 0.1)",
                color: active ? "#ffffff" : "#cbd5e1",
                border: active
                  ? `1px solid ${DECK_COLORS.blueLight}`
                  : `1px solid ${DECK_COLORS.border}`,
                "&:hover": {
                  backgroundColor: active
                    ? DECK_COLORS.blueDark
                    : "rgba(148, 163, 184, 0.18)",
                },
              }}
            />
          );
        })}
      </Box>

      {actionMessage && (
        <Alert
          severity={actionMessage.severity}
          onClose={() => setActionMessage(null)}
          action={
            actionMessage.showOpenDecks ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => navigate("/dashboard")}
              >
                Open Decks
              </Button>
            ) : undefined
          }
        >
          {actionMessage.text}
        </Alert>
      )}

      {search.isLoading ? (
        <Box
          data-testid="loading"
          sx={{ display: "flex", alignItems: "center", gap: 2, py: 4 }}
        >
          <CircularProgress size={24} />
          <Typography color="text.secondary">Loading...</Typography>
        </Box>
      ) : search.error ? (
        <Alert severity="error">{search.error}</Alert>
      ) : filteredGraphs.length === 0 ? (
        <Paper
          sx={{
            p: 5,
            textAlign: "center",
            borderRadius: "14px",
            border: `1px dashed ${DECK_COLORS.borderStrong}`,
            backgroundColor: "rgba(24, 35, 58, 0.45)",
          }}
        >
          <Typography variant="h6" sx={{ color: "#e2e8f0", mb: 0.5 }}>
            No graphs found.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try switching filter tabs or adjusting your search query.
          </Typography>
        </Paper>
      ) : (
        <Box
          data-testid="graph-list"
          sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}
        >
          <GraphList
            graphs={filteredGraphs}
            favoriteUuids={search.favoriteUuids}
            onFavorite={handleFavorite}
            onLoadInEditor={handleLoadInEditor}
            onClone={handleCloneGraph}
            onShare={(graph) => void handleShareGraph(graph)}
            onSelectCreator={handleSelectCreator}
          />

          {search.hasMore && !auth.isDemo && (
            <Box sx={{ display: "flex", justifyContent: "center", pt: 1 }}>
              <Button
                variant="outlined"
                onClick={handleLoadMore}
                disabled={search.isLoadingMore}
                data-testid="discover-load-more"
                startIcon={
                  search.isLoadingMore ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : undefined
                }
              >
                {search.isLoadingMore ? "Loading..." : "Load More Chains"}
              </Button>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};

export default Search;
