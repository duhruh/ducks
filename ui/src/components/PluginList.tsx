import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import SearchIcon from "@mui/icons-material/Search";
import SyncIcon from "@mui/icons-material/Sync";
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useMemo, useState, type DragEvent } from "react";
import type { PluginState } from "../reducers/plugins";
import type { PluginInfo } from "../types/models";

type FilterCategory = "All" | "Ducks" | "VST3" | "FX" | "Inst";

const FILTER_CATEGORIES: FilterCategory[] = ["All", "Ducks", "VST3", "FX", "Inst"];

const RackDrawer = styled(Paper)({
  width: 300,
  height: "100%",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  background: "#1d3f73",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "10px",
  boxShadow: "0 8px 24px rgba(4, 14, 30, 0.35)",
  backgroundImage: "none",
});

const RackTile = styled(ListItem)({
  cursor: "grab",
  display: "flex",
  alignItems: "flex-start",
  gap: "8px",
  padding: "10px",
  marginBottom: "8px",
  borderRadius: "8px",
  background: "#122a4d",
  border: "1px solid rgba(147, 197, 253, 0.16)",
  transition: "border-color 140ms ease, background 140ms ease, transform 120ms ease",
  "&:hover": {
    borderColor: "rgba(255, 212, 59, 0.55)",
    background: "#183766",
    transform: "translateY(-1px)",
  },
  "&:active": {
    cursor: "grabbing",
  },
});

const matchesCategory = (plugin: PluginInfo, category: FilterCategory): boolean => {
  if (category === "All") return true;
  const fmt = (plugin.pluginFormatName ?? "").toUpperCase();
  if (category === "Ducks") return fmt === "DUCKS";
  if (category === "VST3") return fmt.includes("VST3");
  if (category === "Inst") return Boolean(plugin.isInstrument);
  if (category === "FX") return !plugin.isInstrument;
  return true;
};

export interface PluginListProps {
  plugins: PluginState;
  onDragPlugin: (event: DragEvent<HTMLLIElement>, plugin: PluginInfo) => void;
  setPluginFilter: (filter: string) => void;
  refreshPlugins: () => void;
  onBrowsePlugins?: () => void;
}

const PluginList = ({
  plugins,
  onDragPlugin,
  setPluginFilter,
  refreshPlugins,
  onBrowsePlugins,
}: PluginListProps) => {
  const [elevated, setElevated] = useState(false);
  const [category, setCategory] = useState<FilterCategory>("All");

  const filtered = useMemo(() => {
    const query = plugins.filter.trim().toLowerCase();
    return plugins.plugins.filter((plugin) => {
      if (!matchesCategory(plugin, category)) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = `${plugin.descriptiveName} ${plugin.manufacturerName ?? ""} ${plugin.pluginFormatName ?? ""}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [plugins.plugins, plugins.filter, category]);

  return (
    <RackDrawer elevation={0}>
      {/* Header */}
      <Box
        sx={{
          px: 1.5,
          pt: 1.5,
          pb: 1.25,
          borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
          boxShadow: elevated || plugins.elevatedSearch ? "0 6px 14px rgba(2, 6, 23, 0.4)" : "none",
          zIndex: 1,
          transition: "box-shadow 150ms ease",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.25 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 800,
                letterSpacing: "0.1em",
                color: "#e2e8f0",
                fontSize: "0.72rem",
              }}
            >
              PLUGIN RACK
            </Typography>
            <Chip
              label={filtered.length}
              size="small"
              sx={{
                height: 18,
                fontSize: "0.66rem",
                fontWeight: 700,
                color: "#ffd43b",
                bgcolor: alpha("#ffd43b", 0.12),
                border: `1px solid ${alpha("#ffd43b", 0.25)}`,
                "& .MuiChip-label": { px: 0.75 },
              }}
            />
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            {onBrowsePlugins && (
              <Tooltip title="Browse Free VST3 Plugins">
                <IconButton
                  size="small"
                  onClick={onBrowsePlugins}
                  aria-label="browse free vst3 plugins"
                  sx={{
                    color: "#ffd43b",
                    bgcolor: "#102544",
                    border: "1px solid rgba(255, 212, 59, 0.25)",
                    borderRadius: "7px",
                    p: 0.6,
                    "&:hover": {
                      borderColor: alpha("#ffd43b", 0.6),
                      bgcolor: alpha("#ffd43b", 0.12),
                    },
                  }}
                >
                  <ExtensionRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip title="Rescan plugins">
              <IconButton
                size="small"
                onClick={refreshPlugins}
                aria-label="refresh plugins"
                sx={{
                  color: "#b6cbe6",
                  bgcolor: "#102544",
                  border: "1px solid rgba(147, 197, 253, 0.2)",
                  borderRadius: "7px",
                  p: 0.6,
                  "&:hover": {
                    color: "#ffd43b",
                    borderColor: alpha("#ffd43b", 0.4),
                  },
                }}
              >
                <SyncIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        <TextField
          fullWidth
          size="small"
          placeholder="Search plugins..."
          value={plugins.filter}
          onChange={(e) => setPluginFilter(e.target.value)}
          inputProps={{
            "aria-label": "search plugins",
            "data-testid": "filter-plugins-textbox",
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 17, color: "#64748b" }} />
              </InputAdornment>
            ),
          }}
          sx={{
            mb: 1,
            "& .MuiOutlinedInput-root": {
              bgcolor: "#102544",
              color: "#f8fafc",
              fontSize: "0.82rem",
              borderRadius: "8px",
              "& fieldset": {
                borderColor: "rgba(147, 197, 253, 0.2)",
              },
              "&:hover fieldset": {
                borderColor: "rgba(96, 165, 250, 0.4)",
              },
              "&.Mui-focused fieldset": {
                borderColor: "#2979ff",
              },
            },
          }}
        />

        {/* Filter pills */}
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
          {FILTER_CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <Chip
                key={item}
                label={item}
                size="small"
                onClick={() => setCategory(item)}
                sx={{
                  height: 22,
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  color: active ? "#071122" : "#b6cbe6",
                  bgcolor: active ? "#2979ff" : "#102544",
                  border: `1px solid ${
                    active ? "#60a5fa" : "rgba(147, 197, 253, 0.18)"
                  }`,
                  "&:hover": {
                    bgcolor: active ? "#2979ff" : "rgba(41, 121, 255, 0.22)",
                    color: active ? "#071122" : "#f8fafc",
                  },
                }}
              />
            );
          })}
        </Box>
      </Box>

      {/* Scrollable rack tiles */}
      <Box
        sx={{
          overflowY: "auto",
          scrollbarGutter: "stable",
          flexGrow: 1,
          p: 1.25,
          "&::-webkit-scrollbar": { width: 6 },
          "&::-webkit-scrollbar-thumb": {
            background: "rgba(148, 163, 184, 0.2)",
            borderRadius: 3,
          },
        }}
        onScroll={(e) => setElevated(e.currentTarget.scrollTop > 0)}
      >
        {filtered.length === 0 ? (
          <Box sx={{ textAlign: "center", py: 5, px: 2 }}>
            <Typography variant="body2" sx={{ color: "#94a3b8", fontWeight: 600, mb: 0.5 }}>
              No plugins found
            </Typography>
            <Typography variant="caption" sx={{ color: "#64748b", display: "block", mb: onBrowsePlugins ? 2 : 0 }}>
              Try another filter or click refresh to scan installed plugins.
            </Typography>
            {onBrowsePlugins && (
              <Button
                size="small"
                variant="contained"
                startIcon={<ExtensionRoundedIcon />}
                onClick={onBrowsePlugins}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  borderRadius: "8px",
                  bgcolor: "#ffd43b",
                  color: "#071122",
                  "&:hover": { bgcolor: "#ffea70" },
                }}
              >
                Browse Free VST3s
              </Button>
            )}
          </Box>
        ) : (
          <List disablePadding>
            {filtered.map((plugin, i) => {
              const fmt = plugin.pluginFormatName || "VST3";
              const isBuiltin = fmt.toUpperCase() === "DUCKS";
              const isInst = Boolean(plugin.isInstrument);
              return (
                <RackTile
                  key={plugin.name || i}
                  draggable
                  onDragStart={(event) => onDragPlugin(event, plugin)}
                  data-testid={`draggable-plugin-${i}`}
                  disablePadding
                >
                  <DragIndicatorIcon
                    sx={{ fontSize: 16, color: "#475569", mt: 0.3, flexShrink: 0 }}
                  />
                  <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      noWrap
                      sx={{ fontWeight: 600, color: "#f1f5f9", fontSize: "0.84rem", lineHeight: 1.3 }}
                    >
                      {plugin.descriptiveName}
                    </Typography>
                    {plugin.manufacturerName && (
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ display: "block", color: "#94a3b8", fontSize: "0.7rem", mb: 0.6 }}
                      >
                        {plugin.manufacturerName}
                      </Typography>
                    )}
                    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.5, mt: 0.35 }}>
                      <Chip
                        label={isBuiltin ? "DUCKS" : fmt}
                        size="small"
                        sx={{
                          height: 17,
                          fontSize: "0.6rem",
                          fontWeight: 700,
                          color: isBuiltin ? "#071122" : isInst ? "#22c55e" : "#ffd43b",
                          bgcolor: isBuiltin
                            ? "#ffd43b"
                            : isInst
                            ? alpha("#22c55e", 0.12)
                            : alpha("#ffd43b", 0.12),
                          border: `1px solid ${
                            isBuiltin
                              ? "#ffd43b"
                              : isInst
                              ? alpha("#22c55e", 0.3)
                              : alpha("#ffd43b", 0.25)
                          }`,
                          "& .MuiChip-label": { px: 0.6 },
                        }}
                      />
                      <Chip
                        label={`${plugin.numInputChannels} in / ${plugin.numOutputChannels} out`}
                        size="small"
                        sx={{
                          height: 17,
                          fontSize: "0.6rem",
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                          color: "#b6cbe6",
                          bgcolor: "#071122",
                          border: "1px solid rgba(147, 197, 253, 0.18)",
                          "& .MuiChip-label": { px: 0.6 },
                        }}
                      />
                    </Box>
                  </Box>
                </RackTile>
              );
            })}
          </List>
        )}
      </Box>
    </RackDrawer>
  );
};

export default PluginList;
