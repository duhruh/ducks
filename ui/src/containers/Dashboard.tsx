import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DeviceHubRoundedIcon from "@mui/icons-material/DeviceHubRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import WorkspacesRoundedIcon from "@mui/icons-material/WorkspacesRounded";
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Slider,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  createAndEnable,
  deleteSavedGraph,
  fetchGraphs,
  setCurrentlyRunningGraph,
  stopGraph,
  upsertSavedGraph,
} from "../reducers/dashboard";
import { setMasterGain } from "../reducers/ducks";
import { newGraph, setEditGraph, setOwnedGraphName } from "../reducers/graph";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { AudioGraphProto } from "../types/models";

const StyledSwitch = styled(Switch)({
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: DECK_COLORS.ledGreen,
    "&:hover": {
      backgroundColor: alpha(DECK_COLORS.ledGreen, 0.14),
    },
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: DECK_COLORS.green,
    opacity: 0.75,
  },
});

const DB_TICKS = ["0 dB", "-6", "-12", "-24", "-inf"];

function sliderPercentToDbLabel(pct: number, muted: boolean): string {
  if (muted || pct <= 0) return "-inf";
  const db = 20 * Math.log10(pct / 100);
  if (db >= -0.05) return "0.0 dB";
  return `${db.toFixed(1)} dB`;
}

const Dashboard = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const [filterQuery, setFilterQuery] = useState("");
  const [gainPercent, setGainPercent] = useState<number>(75);
  const [muted, setMuted] = useState<boolean>(false);
  const [lastGainBeforeMute, setLastGainBeforeMute] = useState<number>(75);

  const canControlDecks = ducks.isRunning || auth.isDemo;
  const isGainEnabled =
    (ducks.isRunning && dashboard.currentlyRunning !== "") || auth.isDemo;

  const filteredGraphs = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return dashboard.graphs;
    return dashboard.graphs.filter((graph) => {
      if ((graph.id ?? "").toLowerCase().includes(q)) return true;
      return (graph.nodes ?? []).some((n) =>
        (n.instance?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [dashboard.graphs, filterQuery]);

  const handleListGraphs = () => {
    if (auth.isDemo && !ducks.isRunning) {
      return;
    }
    void dispatch(fetchGraphs());
  };

  const handleNewGraph = () => {
    void dispatch(newGraph());
    navigate("/graph");
  };

  const isGraphRunning = (graph: AudioGraphProto) =>
    graph.id === dashboard.currentlyRunning && graph.id !== "";

  const toggleRun = (graph: AudioGraphProto) => {
    if (!canControlDecks) {
      return;
    }
    if (auth.isDemo && !ducks.isRunning) {
      dispatch(
        setCurrentlyRunningGraph(isGraphRunning(graph) ? "" : graph.id)
      );
      return;
    }
    if (isGraphRunning(graph)) {
      void dispatch(stopGraph());
      return;
    }
    void dispatch(createAndEnable(graph));
  };

  const editGraph = (graph: AudioGraphProto) => {
    dispatch(setEditGraph(protoToGraph(graph)));
    navigate("/graph");
  };

  const activatePreset = (preset: StarterPreset) => {
    dispatch(upsertSavedGraph(preset.graph));
    if (ducks.isRunning) {
      void dispatch(createAndEnable(preset.graph));
    } else {
      dispatch(setCurrentlyRunningGraph(preset.graph.id));
    }
  };

  const customizePreset = (preset: StarterPreset) => {
    dispatch(upsertSavedGraph(preset.graph));
    dispatch(setEditGraph(protoToGraph(preset.graph)));
    dispatch(setOwnedGraphName(preset.name));
    navigate("/graph");
  };

  const commitGain = (numeric: number) => {
    if (!isGainEnabled) return;
    if (auth.isDemo && !ducks.isRunning) return;
    const floatVal = numeric === 0 ? 0 : numeric / 100;
    void dispatch(setMasterGain(floatVal));
  };

  const onGainChange = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    setGainPercent(numeric);
    if (numeric > 0 && muted) {
      setMuted(false);
    }
  };

  const onGainChanged = (_e: unknown, value: number | number[]) => {
    const numeric = Array.isArray(value) ? value[0] : value;
    setGainPercent(numeric);
    setMuted(numeric === 0);
    commitGain(numeric);
  };

  const toggleMute = () => {
    if (!isGainEnabled) return;
    if (muted) {
      const restore = lastGainBeforeMute > 0 ? lastGainBeforeMute : 75;
      setMuted(false);
      setGainPercent(restore);
      commitGain(restore);
    } else {
      setLastGainBeforeMute(gainPercent > 0 ? gainPercent : 75);
      setMuted(true);
      setGainPercent(0);
      commitGain(0);
    }
  };

  const displayDb = sliderPercentToDbLabel(gainPercent, muted);

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        px: { xs: 2, md: 3 },
        py: { xs: 1.5, md: 2 },
        minHeight: "100%",
      }}
    >
      <SpectrumAnalyzer
        audio={services.audio}
        isRunning={ducks.isRunning}
        isDemo={auth.isDemo}
        currentAudioDevice={ducks.currentAudioDevice}
        debug={ducks.debug}
      />

      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          gap: 2,
          alignItems: "stretch",
          flexGrow: 1,
          minHeight: 0,
        }}
      >
        <Box
          sx={{
            flexGrow: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <Box>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography variant="h5" sx={{ color: "#f8fafc" }}>
                    Audio Decks
                  </Typography>
                  {auth.isDemo && (
                    <Chip
                      size="small"
                      label="Demo Mode"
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
                <Typography variant="caption" color="text.secondary">
                  {dashboard.graphs.length}{" "}
                  {dashboard.graphs.length === 1 ? "chain" : "chains"} saved
                </Typography>
              </Box>
            </Box>

            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 1,
              }}
            >
              <TextField
                size="small"
                placeholder="Filter chains..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ fontSize: 18, color: "#64748b" }} />
                    </InputAdornment>
                  ),
                }}
                sx={{ width: { xs: "100%", sm: "200px" } }}
              />
              <Button
                data-testid="list-graphs"
                variant="outlined"
                size="small"
                startIcon={<RefreshRoundedIcon />}
                onClick={handleListGraphs}
                sx={{ height: "38px" }}
              >
                List Graphs
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={handleNewGraph}
                sx={{ height: "38px" }}
              >
                New Graph
              </Button>
            </Box>
          </Box>

          {filteredGraphs.length === 0 ? (
            <Paper
              sx={{
                p: 5,
                textAlign: "center",
                borderRadius: "14px",
                border: `1px dashed ${DECK_COLORS.borderStrong}`,
                backgroundColor: "rgba(24, 35, 58, 0.5)",
              }}
            >
              <Typography variant="h6" sx={{ mb: 0.5, color: "#e2e8f0" }}>
                {dashboard.graphs.length === 0
                  ? "No audio chains yet"
                  : "No matching chains"}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {dashboard.graphs.length === 0
                  ? "Create your first modular routing chain or refresh from the audio engine."
                  : "Try clearing your search filter."}
              </Typography>
              {dashboard.graphs.length === 0 && (
                <Button
                  variant="contained"
                  startIcon={<AddRoundedIcon />}
                  onClick={handleNewGraph}
                >
                  Create New Graph
                </Button>
              )}
            </Paper>
          ) : (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  lg: "repeat(2, minmax(0, 1fr))",
                },
                gap: 2,
              }}
            >
              {filteredGraphs.map((graph, i) => {
                const running = isGraphRunning(graph);
                const pluginNames = (graph.nodes ?? [])
                  .filter((n) => n.instance?.name)
                  .map((n) => n.instance!.name);
                const visiblePlugins = pluginNames.slice(0, 3);
                const extraCount = pluginNames.length - visiblePlugins.length;

                return (
                  <Paper
                    key={graph.id || i}
                    sx={{
                      p: 1.75,
                      borderRadius: "14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 1.1,
                      backgroundColor: running ? "#244c88" : DECK_COLORS.panel,
                      border: running
                        ? "1px solid rgba(34, 197, 94, 0.5)"
                        : `1px solid ${DECK_COLORS.border}`,
                      boxShadow: running
                        ? "0 0 0 1px rgba(34, 197, 94, 0.18), 0 8px 24px rgba(0, 0, 0, 0.3)"
                        : "none",
                      transition:
                        "border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease",
                      "&:hover": {
                        borderColor: running
                          ? "rgba(34, 197, 94, 0.72)"
                          : "rgba(96, 165, 250, 0.38)",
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
                        <Chip
                          size="small"
                          label={running ? "LIVE" : "READY"}
                          icon={
                            <Box
                              sx={{
                                width: "6px",
                                height: "6px",
                                borderRadius: "50%",
                                ml: "8px !important",
                                backgroundColor: running
                                  ? DECK_COLORS.ledGreen
                                  : "#64748b",
                                boxShadow: running
                                  ? "0 0 8px rgba(0, 230, 57, 0.9)"
                                  : "none",
                              }}
                            />
                          }
                          sx={{
                            height: "20px",
                            mb: 0.75,
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            letterSpacing: "0.08em",
                            backgroundColor: running
                              ? "rgba(34, 197, 94, 0.14)"
                              : "rgba(100, 116, 139, 0.14)",
                            color: running ? DECK_COLORS.ledGreen : "#94a3b8",
                            border: running
                              ? "1px solid rgba(34, 197, 94, 0.35)"
                              : "1px solid rgba(148, 163, 184, 0.18)",
                          }}
                        />
                        <Typography
                          variant="h6"
                          noWrap
                          sx={{ color: "#f8fafc", fontWeight: 700 }}
                        >
                          {graph.id}
                        </Typography>
                      </Box>

                      <Tooltip title={running ? "Stop Chain" : "Activate Chain"}>
                        <span>
                          <StyledSwitch
                            disabled={!canControlDecks}
                            data-testid={`toggle-run-${i}`}
                            checked={running}
                            onChange={() => toggleRun(graph)}
                            size="small"
                            color="default"
                          />
                        </span>
                      </Tooltip>
                    </Box>

                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                      <Tooltip title="Nodes">
                        <Chip
                          size="small"
                          icon={
                            <WorkspacesRoundedIcon
                              sx={{ fontSize: "14px !important" }}
                            />
                          }
                          label={`${graph.nodes?.length ?? 0} nodes`}
                          variant="outlined"
                          sx={{ fontSize: "0.7rem", height: "24px" }}
                        />
                      </Tooltip>
                      <Tooltip title="Connections">
                        <Chip
                          size="small"
                          icon={
                            <DeviceHubRoundedIcon
                              sx={{ fontSize: "14px !important" }}
                            />
                          }
                          label={`${graph.connections?.length ?? 0} links`}
                          variant="outlined"
                          sx={{ fontSize: "0.7rem", height: "24px" }}
                        />
                      </Tooltip>
                    </Box>

                    {visiblePlugins.length > 0 && (
                      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
                        {visiblePlugins.map((name, idx) => (
                          <Chip
                            key={`${name}-${idx}`}
                            size="small"
                            label={name}
                            sx={{
                              height: "21px",
                              fontSize: "0.66rem",
                              backgroundColor: "rgba(41, 121, 255, 0.12)",
                              color: "#93c5fd",
                              border: "1px solid rgba(96, 165, 250, 0.2)",
                            }}
                          />
                        ))}
                        {extraCount > 0 && (
                          <Chip
                            size="small"
                            label={`+${extraCount}`}
                            sx={{
                              height: "21px",
                              fontSize: "0.66rem",
                              backgroundColor: "rgba(148, 163, 184, 0.12)",
                              color: "#94a3b8",
                            }}
                          />
                        )}
                      </Box>
                    )}

                    <Box
                      sx={{
                        mt: "auto",
                        pt: 0.75,
                        borderTop: `1px solid ${DECK_COLORS.border}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
                        data-testid={`edit-graph-${i}`}
                        onClick={() => editGraph(graph)}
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

                      <Tooltip title="Delete Chain">
                        <IconButton
                          size="small"
                          aria-label={`Delete ${graph.id}`}
                          onClick={() => dispatch(deleteSavedGraph(graph.id))}
                          sx={{
                            color: "#64748b",
                            "&:hover": {
                              color: DECK_COLORS.red,
                              backgroundColor: "rgba(244, 63, 94, 0.12)",
                            },
                          }}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Paper>
                );
              })}
            </Box>
          )}

          {/* Starter Voice Presets */}
          <Box sx={{ mt: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.25 }}>
              <AutoAwesomeRoundedIcon sx={{ fontSize: 18, color: DECK_COLORS.yellow }} />
              <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700 }}>
                Studio Starter Presets
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                1-click voice chains built with native Ducks DSP
              </Typography>
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  md: "repeat(2, minmax(0, 1fr))",
                  xl: "repeat(4, minmax(0, 1fr))",
                },
                gap: 1.5,
              }}
            >
              {STARTER_PRESETS.map((preset) => {
                const isActive =
                  dashboard.currentlyRunning === preset.graph.id;
                return (
                  <Paper
                    key={preset.id}
                    sx={{
                      p: 1.5,
                      borderRadius: "12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.9,
                      backgroundColor: isActive ? "#244c88" : "#122a4d",
                      border: `1px solid ${
                        isActive ? preset.accentColor : "rgba(147, 197, 253, 0.16)"
                      }`,
                      transition: "border-color 180ms ease, background-color 180ms ease",
                      "&:hover": {
                        borderColor: preset.accentColor,
                      },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: preset.accentColor,
                          boxShadow: isActive ? `0 0 8px ${preset.accentColor}` : "none",
                          flexShrink: 0,
                        }}
                      />
                      <Typography variant="subtitle2" sx={{ color: "#f8fafc", fontWeight: 700 }} noWrap>
                        {preset.name}
                      </Typography>
                    </Box>
                    <Typography variant="caption" sx={{ color: "#cbd5e1", lineHeight: 1.35 }}>
                      {preset.tagline}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#94a3b8", fontSize: "0.66rem" }}>
                      Best for: {preset.recommendedFor}
                    </Typography>
                    <Box sx={{ mt: "auto", pt: 0.75, display: "flex", gap: 0.75 }}>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => activatePreset(preset)}
                        sx={{
                          flexGrow: 1,
                          textTransform: "none",
                          fontWeight: 700,
                          fontSize: "0.72rem",
                          borderRadius: "7px",
                          bgcolor: isActive ? DECK_COLORS.ledGreen : preset.accentColor,
                          color: "#071122",
                          "&:hover": {
                            bgcolor: isActive ? "#16a34a" : preset.accentColor,
                            opacity: 0.92,
                          },
                        }}
                      >
                        {isActive ? "Active" : "Activate"}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => customizePreset(preset)}
                        sx={{
                          textTransform: "none",
                          fontWeight: 600,
                          fontSize: "0.72rem",
                          borderRadius: "7px",
                          borderColor: "rgba(147, 197, 253, 0.25)",
                          color: "#dbeafe",
                          "&:hover": {
                            borderColor: "#60a5fa",
                          },
                        }}
                      >
                        Customize
                      </Button>
                    </Box>
                  </Paper>
                );
              })}
            </Box>
          </Box>
        </Box>

        {/* Master Gain Vertical Fader Strip */}
        <Paper
          sx={{
            width: "100px",
            flexShrink: 0,
            borderRadius: "14px",
            backgroundColor: "#122a4d",
            border: `1px solid ${DECK_COLORS.border}`,
            p: 1.5,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: "260px",
          }}
        >
          <Typography
            className="font-mono"
            sx={{
              fontSize: "0.66rem",
              fontWeight: 800,
              letterSpacing: "0.14em",
              color: "#b6cbe6",
            }}
          >
            MASTER
          </Typography>

          <Box
            sx={{
              width: "100%",
              py: 0.4,
              borderRadius: "6px",
              textAlign: "center",
              backgroundColor: DECK_COLORS.oled,
              border: "1px solid rgba(147, 197, 253, 0.18)",
            }}
          >
            <Typography
              className="font-mono"
              sx={{
                fontSize: "0.68rem",
                fontWeight: 700,
                color: muted
                  ? DECK_COLORS.red
                  : isGainEnabled
                  ? DECK_COLORS.yellowLight
                  : "#64748b",
              }}
            >
              {displayDb}
            </Typography>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "stretch",
              justifyItems: "center",
              columnGap: "12px",
              flexGrow: 1,
              py: 1.5,
              width: "100%",
            }}
          >
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                justifySelf: "end",
                height: "100%",
                minHeight: "120px",
                textAlign: "right",
              }}
            >
              {DB_TICKS.map((tick) => (
                <Typography
                  key={tick}
                  className="font-mono"
                  sx={{
                    fontSize: "0.58rem",
                    color: "#94b3d6",
                    lineHeight: 1,
                  }}
                >
                  {tick}
                </Typography>
              ))}
            </Box>

            <Slider
              data-testid="volume-slider"
              aria-label="Gain"
              orientation="vertical"
              value={muted ? 0 : gainPercent}
              onChange={onGainChange}
              onChangeCommitted={onGainChanged}
              disabled={!isGainEnabled}
              sx={{
                padding: "0 !important",
                height: "100%",
                minHeight: "120px",
                "& .MuiSlider-rail": {
                  width: 6,
                  opacity: 1,
                  backgroundColor: DECK_COLORS.oled,
                  border: "1px solid rgba(147, 197, 253, 0.22)",
                },
                "& .MuiSlider-track": {
                  width: 6,
                  border: "none",
                  background: `linear-gradient(0deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.blueLight} 100%)`,
                },
                "& .MuiSlider-thumb": {
                  width: 24,
                  height: 10,
                  borderRadius: "3px",
                  backgroundColor: muted ? DECK_COLORS.red : DECK_COLORS.yellow,
                  border: "1px solid rgba(16, 37, 68, 0.9)",
                  boxShadow: "0 2px 8px rgba(4, 14, 30, 0.55)",
                  "&:hover, &.Mui-focusVisible": {
                    boxShadow: "0 0 0 5px rgba(255, 212, 59, 0.25)",
                  },
                },
              }}
            />

            <Box />
          </Box>

          <Tooltip title={muted ? "Unmute Master" : "Mute Master"}>
            <span>
              <IconButton
                size="small"
                disabled={!isGainEnabled}
                onClick={toggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                sx={{
                  width: "100%",
                  borderRadius: "8px",
                  border: `1px solid ${
                    muted ? "rgba(244, 63, 94, 0.55)" : DECK_COLORS.borderStrong
                  }`,
                  backgroundColor: muted
                    ? "rgba(244, 63, 94, 0.18)"
                    : "rgba(148, 163, 184, 0.08)",
                  color: muted ? DECK_COLORS.red : "#cbd5e1",
                  "&:hover": {
                    backgroundColor: muted
                      ? "rgba(244, 63, 94, 0.28)"
                      : "rgba(148, 163, 184, 0.16)",
                  },
                }}
              >
                {muted ? (
                  <VolumeOffRoundedIcon fontSize="small" />
                ) : (
                  <VolumeUpRoundedIcon fontSize="small" />
                )}
              </IconButton>
            </span>
          </Tooltip>
        </Paper>
      </Box>
    </Box>
  );
};

export default Dashboard;
