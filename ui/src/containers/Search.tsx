import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  InputAdornment,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import GraphList from "../components/GraphList";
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

const FILTER_CHIPS = ["All", "Favorites", "My Published", "Vocal", "Synth", "Mastering"] as const;
type FilterChip = (typeof FILTER_CHIPS)[number];

const Search = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const search = useSelector(selectSearch, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterChip>("All");
  const [cloneMessage, setCloneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (auth.isOffline) {
      return;
    }
    void dispatch(listSearchGraphs(0));
    void dispatch(fetchFavoriteGraphs());
  }, [auth.isOffline, dispatch]);

  const filteredGraphs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return search.graphs.filter((graph) => {
      const uuid = graph.uuid ?? "";
      const meta = uuid ? DEMO_COMMUNITY_META[uuid] : undefined;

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
  }, [search.graphs, search.favoriteUuids, query, activeFilter, auth.user.uuid, auth.user.username]);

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
    setCloneMessage(`Cloned "${baseName}" to your saved chains as "${copyName}".`);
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
          sx={{ width: { xs: "100%", sm: "290px" } }}
        />
      </Box>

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

      {cloneMessage && (
        <Alert
          severity="success"
          onClose={() => setCloneMessage(null)}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => navigate("/dashboard")}
            >
              Open Decks
            </Button>
          }
        >
          {cloneMessage}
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
        <Box data-testid="graph-list">
          <GraphList
            graphs={filteredGraphs}
            favoriteUuids={search.favoriteUuids}
            onFavorite={handleFavorite}
            onLoadInEditor={handleLoadInEditor}
            onClone={handleCloneGraph}
          />
        </Box>
      )}
    </Box>
  );
};

export default Search;
