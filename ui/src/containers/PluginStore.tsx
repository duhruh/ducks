import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import ExtensionRoundedIcon from "@mui/icons-material/ExtensionRounded";
import FolderOpenRoundedIcon from "@mui/icons-material/FolderOpenRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import VerifiedRoundedIcon from "@mui/icons-material/VerifiedRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { listPlugins } from "../reducers/plugins";
import { selectDucks, useAppDispatch } from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type {
  CatalogPlugin,
  InstalledPluginRecord,
  PluginStoreProgress,
} from "../types/ducksApi";

type StoreCategory = "all" | "effect" | "instrument" | "installed";
type SortOption = "popular" | "newest" | "name";

const PAGE_SIZE = 24;

const StoreRoot = styled(Box)({
  minHeight: "100%",
  padding: "22px 26px 32px",
  background: DECK_COLORS.canvas,
  display: "flex",
  flexDirection: "column",
  gap: "18px",
  boxSizing: "border-box",
});

const PluginCard = styled(Paper)({
  display: "flex",
  flexDirection: "column",
  background: "#1d3f73",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "12px",
  overflow: "hidden",
  backgroundImage: "none",
  transition: "border-color 150ms ease, transform 150ms ease, box-shadow 150ms ease",
  "&:hover": {
    borderColor: "rgba(255, 212, 59, 0.45)",
    transform: "translateY(-2px)",
    boxShadow: "0 14px 28px rgba(4, 14, 30, 0.42)",
  },
});

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) {
    return "";
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDownloads(count: number): string {
  if (!count || count <= 0) {
    return "";
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  }
  return String(count);
}

function getProgressLabel(progress: PluginStoreProgress): string {
  switch (progress.phase) {
    case "downloading":
      return `Downloading ${Math.round(progress.progress ?? 0)}%`;
    case "verifying":
      return "Verifying SHA-256...";
    case "extracting":
      return "Extracting VST3...";
    case "probing":
      return "Validating VST3...";
    case "installing":
      return "Installing...";
    case "uninstalling":
      return "Removing...";
    default:
      return progress.message;
  }
}

const PluginStore = () => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const dispatch = useAppDispatch();
  const pluginStoreApi = window.ducksApi?.pluginStore;

  const [catalog, setCatalog] = useState<CatalogPlugin[]>([]);
  const [installed, setInstalled] = useState<Record<string, InstalledPluginRecord>>({});
  const [loading, setLoading] = useState<boolean>(Boolean(pluginStoreApi));
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [managedDir, setManagedDir] = useState<string>("");

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<StoreCategory>("effect");
  const [sortBy, setSortBy] = useState<SortOption>("popular");
  const [oneClickOnly, setOneClickOnly] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [progressBySlug, setProgressBySlug] = useState<Record<string, PluginStoreProgress>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [snackbar, setSnackbar] = useState<{
    severity: "success" | "info" | "warning" | "error";
    text: string;
  } | null>(null);

  const loadCatalog = useCallback(
    async (forceRefresh = false) => {
      if (!pluginStoreApi) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await pluginStoreApi.fetchCatalog({ forceRefresh });
        setCatalog(res.plugins ?? []);
        setInstalled(res.installed ?? {});
        setWarning(res.warning ?? null);
        if (res.managedDir) {
          setManagedDir(res.managedDir);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [pluginStoreApi]
  );

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  useEffect(() => {
    if (!pluginStoreApi?.onProgress) {
      return;
    }
    return pluginStoreApi.onProgress((event) => {
      setProgressBySlug((prev) => {
        if (event.phase === "installed") {
          const next = { ...prev };
          delete next[event.slug];
          return next;
        }
        return { ...prev, [event.slug]: event };
      });
    });
  }, [pluginStoreApi]);

  const installedCount = Object.keys(installed).length;

  const filteredPlugins = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = catalog.filter((plugin) => {
      if (category === "installed") {
        if (!installed[plugin.slug]) {
          return false;
        }
      } else {
        if (oneClickOnly && plugin.installMethod !== "archive") {
          return false;
        }
        if (category === "effect" && plugin.type !== "effect") {
          return false;
        }
        if (category === "instrument" && plugin.type !== "instrument") {
          return false;
        }
      }

      if (!q) {
        return true;
      }
      const haystack = [
        plugin.name,
        plugin.author,
        plugin.description,
        plugin.slug,
        ...plugin.tags,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    const sorted = list.slice();
    if (sortBy === "newest") {
      sorted.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) => {
        if (b.downloads !== a.downloads) {
          return b.downloads - a.downloads;
        }
        return a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [catalog, installed, query, category, oneClickOnly, sortBy]);

  const visiblePlugins = filteredPlugins.slice(0, visibleCount);
  const hasMore = visiblePlugins.length < filteredPlugins.length;

  const handleInstall = async (plugin: CatalogPlugin) => {
    if (!pluginStoreApi) {
      return;
    }
    setProgressBySlug((prev) => ({
      ...prev,
      [plugin.slug]: {
        slug: plugin.slug,
        phase: "downloading",
        progress: 0,
        message: `Downloading ${plugin.name}...`,
      },
    }));

    try {
      const record = await pluginStoreApi.install(plugin.slug);
      setInstalled((prev) => ({ ...prev, [plugin.slug]: record }));
      setProgressBySlug((prev) => {
        const next = { ...prev };
        delete next[plugin.slug];
        return next;
      });
      if (ducks.isRunning) {
        void dispatch(listPlugins({ forceRescan: true }));
        setSnackbar({
          severity: "success",
          text: `Installed ${plugin.name} v${record.version} — ready in Graph Editor`,
        });
      } else {
        setSnackbar({
          severity: "info",
          text: `Installed ${plugin.name} v${record.version} — start the audio engine to use it in Graph Editor`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProgressBySlug((prev) => ({
        ...prev,
        [plugin.slug]: {
          slug: plugin.slug,
          phase: "error",
          message: msg,
          error: msg,
        },
      }));
      setSnackbar({ severity: "error", text: `Failed to install ${plugin.name}: ${msg}` });
    }
  };

  const handleUninstall = async (plugin: CatalogPlugin) => {
    if (!pluginStoreApi) {
      return;
    }
    try {
      const nextInstalled = await pluginStoreApi.uninstall(plugin.slug);
      setInstalled(nextInstalled);
      setProgressBySlug((prev) => {
        const next = { ...prev };
        delete next[plugin.slug];
        return next;
      });
      if (ducks.isRunning) {
        void dispatch(listPlugins({ forceRescan: true }));
      }
      setSnackbar({
        severity: "info",
        text: `Removed ${plugin.name}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSnackbar({ severity: "error", text: `Failed to remove ${plugin.name}: ${msg}` });
    }
  };

  const handleOpenExternal = (url: string) => {
    if (!url || !pluginStoreApi?.openExternal) {
      return;
    }
    void pluginStoreApi.openExternal(url).catch((err) => {
      setSnackbar({
        severity: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    });
  };

  const handleRescanEngine = () => {
    void dispatch(listPlugins({ forceRescan: true }));
    setSnackbar({ severity: "info", text: "Rescanning installed VST3 plugins..." });
  };

  return (
    <StoreRoot data-testid="plugin-store">
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 2,
        }}
      >
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mb: 0.5 }}>
            <Typography
              variant="h5"
              sx={{ fontWeight: 800, color: DECK_COLORS.textPrimary, letterSpacing: "-0.02em" }}
            >
              Free VST3 Plugin Store
            </Typography>
            <Chip
              label={`${filteredPlugins.length} plugins`}
              size="small"
              className="font-mono"
              sx={{
                height: 22,
                fontSize: "0.7rem",
                fontWeight: 700,
                color: DECK_COLORS.yellow,
                bgcolor: alpha(DECK_COLORS.yellow, 0.12),
                border: `1px solid ${alpha(DECK_COLORS.yellow, 0.3)}`,
              }}
            />
          </Box>
          <Typography variant="body2" sx={{ color: DECK_COLORS.textSecondary }}>
            Browse open-source VST3 plugins from the Open Audio Stack community registry.
            Archives are SHA-256 verified, probed out-of-process, and installed per-user with no admin prompt.
          </Typography>
          {managedDir && (
            <Typography
              variant="caption"
              className="font-mono"
              sx={{ color: "#8aa8ce", display: "block", mt: 0.5 }}
            >
              Install folder: {managedDir}
            </Typography>
          )}
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<FolderOpenRoundedIcon />}
            disabled={!pluginStoreApi}
            onClick={() => void pluginStoreApi?.openPluginsFolder()}
            sx={{
              textTransform: "none",
              borderRadius: "8px",
              borderColor: "rgba(147, 197, 253, 0.28)",
              color: "#dbeafe",
            }}
          >
            Open VST3 Folder
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<SyncRoundedIcon />}
            disabled={!ducks.isRunning}
            onClick={handleRescanEngine}
            data-testid="plugin-store-rescan-button"
            sx={{
              textTransform: "none",
              borderRadius: "8px",
              borderColor: "rgba(147, 197, 253, 0.28)",
              color: "#dbeafe",
            }}
          >
            Rescan Engine
          </Button>
          <Button
            size="small"
            variant="contained"
            startIcon={<RefreshRoundedIcon />}
            disabled={!pluginStoreApi || loading}
            onClick={() => void loadCatalog(true)}
            sx={{
              textTransform: "none",
              borderRadius: "8px",
              fontWeight: 700,
              bgcolor: DECK_COLORS.blue,
              "&:hover": { bgcolor: DECK_COLORS.blueDark },
            }}
          >
            Refresh Catalog
          </Button>
        </Box>
      </Box>

      {!pluginStoreApi && (
        <Alert
          severity="info"
          sx={{
            bgcolor: alpha(DECK_COLORS.blue, 0.14),
            border: `1px solid ${alpha(DECK_COLORS.blueLight, 0.35)}`,
            color: "#dbeafe",
          }}
        >
          Plugin browsing and 1-click VST3 installation require the Ducks desktop app.
        </Alert>
      )}

      {warning && (
        <Alert severity="warning" onClose={() => setWarning(null)}>
          {warning}
        </Alert>
      )}

      {error && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void loadCatalog(true)}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* Filter & sort bar */}
      <Paper
        elevation={0}
        sx={{
          p: 1.5,
          borderRadius: "12px",
          bgcolor: "#102544",
          border: "1px solid rgba(147, 197, 253, 0.18)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1.5,
          backgroundImage: "none",
        }}
      >
        <TextField
          size="small"
          placeholder="Search plugins, authors, or tags..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          inputProps={{
            "aria-label": "Search plugin store",
            "data-testid": "plugin-store-search",
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon sx={{ fontSize: 18, color: "#64748b" }} />
              </InputAdornment>
            ),
          }}
          sx={{
            flexGrow: 1,
            minWidth: 220,
            "& .MuiOutlinedInput-root": {
              bgcolor: "#0d203c",
              color: "#f8fafc",
              borderRadius: "8px",
              "& fieldset": { borderColor: "rgba(147, 197, 253, 0.2)" },
            },
          }}
        />

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {(
            [
              { id: "effect", label: "Effects" },
              { id: "instrument", label: "Instruments" },
              { id: "all", label: "All" },
              { id: "installed", label: `Installed (${installedCount})` },
            ] as { id: StoreCategory; label: string }[]
          ).map((item) => {
            const active = category === item.id;
            return (
              <Chip
                key={item.id}
                label={item.label}
                size="small"
                clickable
                data-testid={`plugin-store-category-${item.id}`}
                onClick={() => {
                  setCategory(item.id);
                  setVisibleCount(PAGE_SIZE);
                }}
                sx={{
                  height: 28,
                  fontWeight: 700,
                  fontSize: "0.75rem",
                  color: active ? "#071122" : "#dbeafe",
                  bgcolor: active ? DECK_COLORS.yellow : "#1d3f73",
                  border: `1px solid ${
                    active ? DECK_COLORS.yellow : "rgba(147, 197, 253, 0.22)"
                  }`,
                  "&:hover": {
                    bgcolor: active ? DECK_COLORS.yellowLight : "#244c88",
                  },
                }}
              />
            );
          })}
        </Box>

        <Select
          size="small"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          inputProps={{ "aria-label": "Sort plugins" }}
          sx={{
            minWidth: 144,
            bgcolor: "#0d203c",
            color: "#f8fafc",
            borderRadius: "8px",
            fontSize: "0.82rem",
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor: "rgba(147, 197, 253, 0.2)",
            },
          }}
        >
          <MenuItem value="popular">Most Popular</MenuItem>
          <MenuItem value="newest">Newest</MenuItem>
          <MenuItem value="name">Name A–Z</MenuItem>
        </Select>

        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={oneClickOnly}
              onChange={(e) => {
                setOneClickOnly(e.target.checked);
                setVisibleCount(PAGE_SIZE);
              }}
              inputProps={{ "data-testid": "plugin-store-one-click-toggle" } as React.InputHTMLAttributes<HTMLInputElement>}
            />
          }
          label={
            <Typography variant="caption" sx={{ color: "#dbeafe", fontWeight: 600 }}>
              1-Click Installs Only
            </Typography>
          }
          sx={{ ml: 0 }}
        />
      </Paper>

      {/* Catalog Grid */}
      {loading && catalog.length === 0 ? (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            py: 10,
            gap: 2,
          }}
        >
          <CircularProgress sx={{ color: DECK_COLORS.yellow }} />
          <Typography variant="body2" sx={{ color: DECK_COLORS.textSecondary }}>
            Loading Open Audio Stack plugin catalog...
          </Typography>
        </Box>
      ) : filteredPlugins.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            py: 8,
            px: 3,
            textAlign: "center",
            borderRadius: "12px",
            bgcolor: "#102544",
            border: "1px dashed rgba(147, 197, 253, 0.25)",
            backgroundImage: "none",
          }}
        >
          <ExtensionRoundedIcon sx={{ fontSize: 40, color: "#64748b", mb: 1 }} />
          <Typography variant="subtitle1" sx={{ color: "#f8fafc", fontWeight: 700, mb: 0.5 }}>
            No matching plugins
          </Typography>
          <Typography variant="body2" sx={{ color: "#94a3b8" }}>
            {category === "installed"
              ? "You haven't installed any plugins from the store yet."
              : "Try adjusting your search query, category filter, or turning off 1-Click Installs Only."}
          </Typography>
        </Paper>
      ) : (
        <>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                md: "repeat(2, minmax(0, 1fr))",
                xl: "repeat(3, minmax(0, 1fr))",
              },
              gap: 2,
            }}
          >
            {visiblePlugins.map((plugin) => {
              const record = installed[plugin.slug];
              const isInstalled = Boolean(record);
              const hasUpdate = Boolean(
                record && plugin.version && record.version !== plugin.version
              );
              const activeProgress = progressBySlug[plugin.slug];
              const isBusy =
                Boolean(activeProgress) && activeProgress.phase !== "error";
              const showImage = Boolean(plugin.image) && !failedImages[plugin.slug];

              return (
                <PluginCard key={plugin.slug} data-testid={`store-card-${plugin.slug}`}>
                  {/* Screenshot / fallback banner */}
                  <Box
                    sx={{
                      height: 128,
                      bgcolor: "#071122",
                      position: "relative",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      borderBottom: "1px solid rgba(147, 197, 253, 0.14)",
                    }}
                  >
                    {showImage ? (
                      <Box
                        component="img"
                        src={plugin.image}
                        alt={plugin.name}
                        loading="lazy"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [plugin.slug]: true }))
                        }
                        sx={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      <ExtensionRoundedIcon sx={{ fontSize: 44, color: "rgba(96, 165, 250, 0.35)" }} />
                    )}

                    {/* Top badges */}
                    <Box
                      sx={{
                        position: "absolute",
                        top: 8,
                        left: 8,
                        right: 8,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                        <Chip
                          label={plugin.type === "instrument" ? "INSTRUMENT" : plugin.type === "effect" ? "EFFECT" : plugin.type.toUpperCase()}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            bgcolor:
                              plugin.type === "instrument"
                                ? "rgba(34, 197, 94, 0.9)"
                                : "rgba(41, 121, 255, 0.9)",
                            color: plugin.type === "instrument" ? "#05080d" : "#f8fafc",
                            backdropFilter: "blur(6px)",
                          }}
                        />
                        {plugin.license && (
                          <Chip
                            label={plugin.license.toUpperCase()}
                            size="small"
                            className="font-mono"
                            sx={{
                              height: 20,
                              fontSize: "0.6rem",
                              fontWeight: 700,
                              bgcolor: "rgba(5, 8, 13, 0.78)",
                              color: "#dbeafe",
                              border: "1px solid rgba(147, 197, 253, 0.25)",
                            }}
                          />
                        )}
                      </Box>

                      {plugin.verified && (
                        <Tooltip title="Verified in Open Audio Stack registry">
                          <VerifiedRoundedIcon
                            sx={{
                              fontSize: 18,
                              color: DECK_COLORS.yellow,
                              filter: "drop-shadow(0 1px 4px rgba(0,0,0,0.8))",
                            }}
                          />
                        </Tooltip>
                      )}
                    </Box>
                  </Box>

                  {/* Body */}
                  <Box
                    sx={{
                      p: 1.75,
                      display: "flex",
                      flexDirection: "column",
                      gap: 1,
                      flexGrow: 1,
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="subtitle1"
                          noWrap
                          sx={{ fontWeight: 800, color: "#f8fafc", lineHeight: 1.2 }}
                        >
                          {plugin.name}
                        </Typography>
                        <Typography variant="caption" noWrap sx={{ color: "#94a3b8", display: "block" }}>
                          {plugin.author || plugin.slug}
                          {plugin.version ? ` · v${plugin.version}` : ""}
                        </Typography>
                      </Box>
                      {plugin.url && (
                        <Tooltip title="View source / homepage">
                          <IconButton
                            size="small"
                            aria-label={`Open homepage for ${plugin.name}`}
                            onClick={() => handleOpenExternal(plugin.url)}
                            sx={{ color: "#94a3b8", "&:hover": { color: DECK_COLORS.yellow } }}
                          >
                            <OpenInNewRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>

                    <Typography
                      variant="body2"
                      sx={{
                        color: "#b6cbe6",
                        fontSize: "0.82rem",
                        lineHeight: 1.45,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                        minHeight: "2.4em",
                      }}
                    >
                      {plugin.description || "Open-source VST3 audio plugin."}
                    </Typography>

                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, alignItems: "center" }}>
                      {plugin.tags.slice(0, 3).map((tag) => (
                        <Chip
                          key={tag}
                          label={tag}
                          size="small"
                          sx={{
                            height: 18,
                            fontSize: "0.62rem",
                            color: "#b6cbe6",
                            bgcolor: "#102544",
                            border: "1px solid rgba(147, 197, 253, 0.16)",
                          }}
                        />
                      ))}
                      <Box sx={{ flexGrow: 1 }} />
                      {plugin.size > 0 && (
                        <Typography variant="caption" className="font-mono" sx={{ color: "#8aa8ce" }}>
                          {formatBytes(plugin.size)}
                        </Typography>
                      )}
                      {plugin.downloads > 0 && (
                        <Typography variant="caption" className="font-mono" sx={{ color: "#8aa8ce" }}>
                          · {formatDownloads(plugin.downloads)} dl
                        </Typography>
                      )}
                    </Box>

                    {activeProgress && activeProgress.phase !== "error" && (
                      <Box sx={{ pt: 0.5 }}>
                        <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                          <Typography variant="caption" sx={{ color: DECK_COLORS.yellow, fontWeight: 700 }}>
                            {getProgressLabel(activeProgress)}
                          </Typography>
                        </Box>
                        <LinearProgress
                          variant={
                            activeProgress.phase === "downloading"
                              ? "determinate"
                              : "indeterminate"
                          }
                          value={Math.max(0, Math.min(100, activeProgress.progress ?? 0))}
                          sx={{
                            height: 5,
                            borderRadius: 99,
                            bgcolor: "rgba(148, 163, 184, 0.18)",
                            "& .MuiLinearProgress-bar": {
                              background: `linear-gradient(90deg, ${DECK_COLORS.blue} 0%, ${DECK_COLORS.yellow} 100%)`,
                            },
                          }}
                        />
                      </Box>
                    )}

                    {activeProgress?.phase === "error" && (
                      <Typography variant="caption" sx={{ color: "#fca5a5" }}>
                        {activeProgress.error || activeProgress.message}
                      </Typography>
                    )}

                    {/* Action footer */}
                    <Box
                      sx={{
                        mt: "auto",
                        pt: 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        borderTop: "1px solid rgba(147, 197, 253, 0.12)",
                      }}
                    >
                      {isInstalled ? (
                        <>
                          <Chip
                            icon={<CheckCircleRoundedIcon sx={{ fontSize: 14, color: "#00e639 !important" }} />}
                            label={hasUpdate ? `Installed v${record.version}` : "Installed"}
                            size="small"
                            sx={{
                              height: 26,
                              fontWeight: 700,
                              fontSize: "0.72rem",
                              color: "#4ade80",
                              bgcolor: alpha("#22c55e", 0.12),
                              border: `1px solid ${alpha("#22c55e", 0.35)}`,
                            }}
                          />
                          <Box sx={{ flexGrow: 1 }} />
                          {hasUpdate && plugin.installMethod === "archive" && (
                            <Button
                              size="small"
                              variant="contained"
                              disabled={isBusy || !pluginStoreApi}
                              onClick={() => void handleInstall(plugin)}
                              sx={{
                                textTransform: "none",
                                fontWeight: 700,
                                borderRadius: "8px",
                                bgcolor: DECK_COLORS.yellow,
                                color: "#071122",
                                "&:hover": { bgcolor: DECK_COLORS.yellowLight },
                              }}
                            >
                              Update
                            </Button>
                          )}
                          <Tooltip title="Uninstall plugin">
                            <IconButton
                              size="small"
                              aria-label={`Uninstall ${plugin.name}`}
                              data-testid={`uninstall-button-${plugin.slug}`}
                              disabled={isBusy || !pluginStoreApi}
                              onClick={() => void handleUninstall(plugin)}
                              sx={{
                                color: "#fca5a5",
                                border: "1px solid rgba(248, 113, 113, 0.3)",
                                borderRadius: "8px",
                                "&:hover": { bgcolor: "rgba(239, 68, 68, 0.15)" },
                              }}
                            >
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : plugin.installMethod === "archive" ? (
                        <Button
                          fullWidth
                          size="small"
                          variant="contained"
                          startIcon={<DownloadRoundedIcon />}
                          data-testid={`install-button-${plugin.slug}`}
                          disabled={isBusy || !pluginStoreApi}
                          onClick={() => void handleInstall(plugin)}
                          sx={{
                            textTransform: "none",
                            fontWeight: 800,
                            borderRadius: "8px",
                            bgcolor: DECK_COLORS.yellow,
                            color: "#071122",
                            "&:hover": { bgcolor: DECK_COLORS.yellowLight },
                          }}
                        >
                          {isBusy ? "Installing..." : "Install"}
                        </Button>
                      ) : (
                        <Button
                          fullWidth
                          size="small"
                          variant="outlined"
                          endIcon={<OpenInNewRoundedIcon />}
                          onClick={() => handleOpenExternal(plugin.downloadUrl)}
                          sx={{
                            textTransform: "none",
                            fontWeight: 700,
                            borderRadius: "8px",
                            borderColor: "rgba(147, 197, 253, 0.35)",
                            color: "#dbeafe",
                          }}
                        >
                          Download Page
                        </Button>
                      )}
                    </Box>
                  </Box>
                </PluginCard>
              );
            })}
          </Box>

          {hasMore && (
            <Box sx={{ display: "flex", justifyContent: "center", pt: 1 }}>
              <Button
                variant="outlined"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  borderRadius: "8px",
                  px: 3,
                  borderColor: "rgba(147, 197, 253, 0.35)",
                  color: "#dbeafe",
                }}
              >
                Show More ({filteredPlugins.length - visiblePlugins.length} remaining)
              </Button>
            </Box>
          )}
        </>
      )}

      <Snackbar
        open={Boolean(snackbar)}
        autoHideDuration={5000}
        onClose={(_e, reason) => {
          if (reason !== "clickaway") {
            setSnackbar(null);
          }
        }}
      >
        {snackbar ? (
          <Alert severity={snackbar.severity} onClose={() => setSnackbar(null)}>
            {snackbar.text}
          </Alert>
        ) : undefined}
      </Snackbar>
    </StoreRoot>
  );
};

export default PluginStore;
