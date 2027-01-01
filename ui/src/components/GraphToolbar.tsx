import AddIcon from "@mui/icons-material/Add";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";
import FileUploadRoundedIcon from "@mui/icons-material/FileUploadRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PianoIcon from "@mui/icons-material/Piano";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import RedoRoundedIcon from "@mui/icons-material/RedoRounded";
import SaveAsRoundedIcon from "@mui/icons-material/SaveAsRounded";
import SaveIcon from "@mui/icons-material/Save";
import ShareIcon from "@mui/icons-material/Share";
import StopIcon from "@mui/icons-material/Stop";
import UndoRoundedIcon from "@mui/icons-material/UndoRounded";
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useRef, type ChangeEvent } from "react";

const ToolbarShell = styled(Box)({
  display: "flex",
  flexDirection: "row",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "12px",
  padding: "10px 14px",
  background: "#1d3f73",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "10px",
  boxShadow: "0 6px 18px rgba(4, 14, 30, 0.35)",
});

const ActionIconButton = styled(IconButton)({
  color: "#cbd5e1",
  background: "rgba(16, 37, 68, 0.72)",
  border: "1px solid rgba(147, 197, 253, 0.18)",
  borderRadius: "8px",
  width: 36,
  height: 36,
  transition: "all 140ms ease",
  "&:hover": {
    color: "#f8fafc",
    background: "rgba(41, 121, 255, 0.18)",
    borderColor: "rgba(96, 165, 250, 0.45)",
  },
  "&:disabled": {
    color: "rgba(148, 163, 184, 0.35)",
    background: "rgba(16, 37, 68, 0.4)",
    borderColor: "rgba(147, 197, 253, 0.08)",
  },
});

export interface GraphToolbarProps {
  name: string;
  onNameChange: (name: string) => void;
  newGraph: () => void;
  onDelete: () => void;
  saveGraph: () => void;
  runGraph: () => void;
  onStopGraph?: () => void;
  onShareGraph?: () => void;
  canPublish?: boolean;
  isPublished?: boolean;
  onTogglePublish?: () => void;
  isRunning?: boolean;
  liveLabel?: string;
  isBuiltInDefault?: boolean;
  isBuiltInDefaultModified?: boolean;
  hasGraph?: boolean;
  hasMidi: boolean;
  addOrRemoveMidi: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  abSlot?: "A" | "B";
  onSwitchAbSlot?: (slot: "A" | "B") => void;
  onCopyAbSlot?: () => void;
  onExportGraph?: () => void;
  onImportGraph?: (file: File) => void;
}

const GraphToolbar = ({
  name,
  onNameChange,
  newGraph,
  onDelete,
  saveGraph,
  runGraph,
  onStopGraph,
  onShareGraph,
  canPublish = false,
  isPublished = false,
  onTogglePublish,
  isRunning = false,
  liveLabel,
  isBuiltInDefault = false,
  isBuiltInDefaultModified = false,
  hasGraph = true,
  hasMidi,
  addOrRemoveMidi,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  abSlot = "A",
  onSwitchAbSlot,
  onCopyAbSlot,
  onExportGraph,
  onImportGraph,
}: GraphToolbarProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePlayStop = () => {
    if (isRunning && onStopGraph) {
      onStopGraph();
    } else {
      runGraph();
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && onImportGraph) {
      onImportGraph(file);
    }
    event.target.value = "";
  };

  return (
    <ToolbarShell>
      {/* Inline title & live status */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexGrow: 1, minWidth: 240 }}>
        <TextField
          data-testid="graph-name"
          id="graph-name-input"
          placeholder="Untitled Patch"
          variant="outlined"
          size="small"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          inputProps={{ "aria-label": "Graph Name" }}
          sx={{
            flexGrow: 1,
            maxWidth: 320,
            "& .MuiOutlinedInput-root": {
              bgcolor: "#102544",
              color: "#f8fafc",
              fontWeight: 600,
              fontSize: "0.9rem",
              borderRadius: "8px",
              "& fieldset": {
                borderColor: "rgba(147, 197, 253, 0.2)",
              },
              "&:hover fieldset": {
                borderColor: "rgba(96, 165, 250, 0.45)",
              },
              "&.Mui-focused fieldset": {
                borderColor: "#2979ff",
              },
            },
          }}
        />

        <Chip
          size="small"
          icon={
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                ml: "8px !important",
                bgcolor: isRunning ? "#22c55e" : "#64748b",
                boxShadow: isRunning ? "0 0 10px #22c55e" : "none",
              }}
            />
          }
          label={isRunning ? (liveLabel ? `LIVE • ${liveLabel}` : "LIVE") : "IDLE"}
          sx={{
            fontWeight: 700,
            fontSize: "0.68rem",
            letterSpacing: "0.06em",
            height: 26,
            color: isRunning ? "#4ade80" : "#94a3b8",
            bgcolor: isRunning ? alpha("#22c55e", 0.12) : "rgba(16, 37, 68, 0.72)",
            border: `1px solid ${
              isRunning ? alpha("#22c55e", 0.35) : "rgba(147, 197, 253, 0.2)"
            }`,
          }}
        />
        {isBuiltInDefault ? (
          isBuiltInDefaultModified ? (
            <>
              <Tooltip title="You modified a built-in preset. Changes audition live, but require Save As Copy to keep.">
                <Chip
                  size="small"
                  data-testid="builtin-modified-badge"
                  icon={
                    <Box
                      sx={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        ml: "8px !important",
                        bgcolor: "#fbbf24",
                        boxShadow: "0 0 8px rgba(251, 191, 36, 0.85)",
                      }}
                    />
                  }
                  label="MODIFIED · UNSAVED"
                  sx={{
                    fontWeight: 800,
                    fontSize: "0.64rem",
                    letterSpacing: "0.06em",
                    height: 24,
                    color: "#fde68a",
                    bgcolor: alpha("#f59e0b", 0.16),
                    border: `1px solid ${alpha("#fbbf24", 0.48)}`,
                  }}
                />
              </Tooltip>
              <Button
                size="small"
                variant="outlined"
                data-testid="save-as-copy-button"
                startIcon={<SaveAsRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={saveGraph}
                sx={{
                  height: 26,
                  px: 1.2,
                  borderRadius: "7px",
                  textTransform: "none",
                  fontWeight: 800,
                  fontSize: "0.7rem",
                  color: "#ffd43b",
                  borderColor: alpha("#ffd43b", 0.55),
                  bgcolor: alpha("#ffd43b", 0.1),
                  whiteSpace: "nowrap",
                  "&:hover": {
                    borderColor: "#ffd43b",
                    bgcolor: alpha("#ffd43b", 0.2),
                  },
                }}
              >
                Save As Copy
              </Button>
            </>
          ) : (
            <Tooltip title="Built-in starter preset — edits audition live and require Save As Copy to keep.">
              <Chip
                size="small"
                data-testid="builtin-default-badge"
                label="BUILT-IN"
                sx={{
                  fontWeight: 800,
                  fontSize: "0.64rem",
                  letterSpacing: "0.08em",
                  height: 24,
                  color: "#bfdbfe",
                  bgcolor: alpha("#3b82f6", 0.12),
                  border: `1px solid ${alpha("#93c5fd", 0.42)}`,
                }}
              />
            </Tooltip>
          )
        ) : (
          hasGraph && (
            <Tooltip title="Custom chain changes auto-save immediately and sync live to the audio engine.">
              <Chip
                size="small"
                data-testid="custom-autosaved-badge"
                icon={
                  <CheckCircleOutlineRoundedIcon
                    sx={{
                      fontSize: "14px !important",
                      color: "#4ade80 !important",
                      ml: "6px !important",
                    }}
                  />
                }
                label="AUTO-SAVED"
                sx={{
                  fontWeight: 700,
                  fontSize: "0.64rem",
                  letterSpacing: "0.06em",
                  height: 24,
                  color: "#86efac",
                  bgcolor: alpha("#22c55e", 0.1),
                  border: `1px solid ${alpha("#22c55e", 0.32)}`,
                }}
              />
            </Tooltip>
          )
        )}
      </Box>

      {/* Primary Play / Stop */}
      <Button
        onClick={handlePlayStop}
        data-testid="run-graph-button"
        variant="contained"
        startIcon={isRunning ? <StopIcon /> : <PlayArrowIcon />}
        sx={{
          fontWeight: 700,
          letterSpacing: "0.04em",
          px: 2.25,
          height: 36,
          borderRadius: "8px",
          textTransform: "none",
          bgcolor: isRunning ? "#22c55e" : "#ffd43b",
          color: "#071122",
          boxShadow: isRunning
            ? "0 0 18px rgba(34, 197, 94, 0.45)"
            : "0 0 14px rgba(255, 212, 59, 0.3)",
          "&:hover": {
            bgcolor: isRunning ? "#16a34a" : "#ffea70",
            boxShadow: isRunning
              ? "0 0 22px rgba(34, 197, 94, 0.6)"
              : "0 0 20px rgba(255, 212, 59, 0.45)",
          },
        }}
      >
        {isRunning ? "Stop Live" : "Go Live"}
      </Button>

      <Divider
        orientation="vertical"
        flexItem
        sx={{ borderColor: "rgba(148, 163, 184, 0.14)", my: 0.5 }}
      />

      {/* Graph actions */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <Tooltip title="Undo (Ctrl+Z)">
          <span>
            <ActionIconButton
              onClick={onUndo}
              disabled={!canUndo}
              data-testid="undo-graph-button"
              aria-label="Undo"
            >
              <UndoRoundedIcon sx={{ fontSize: 18 }} />
            </ActionIconButton>
          </span>
        </Tooltip>
        <Tooltip title="Redo (Ctrl+Y)">
          <span>
            <ActionIconButton
              onClick={onRedo}
              disabled={!canRedo}
              data-testid="redo-graph-button"
              aria-label="Redo"
            >
              <RedoRoundedIcon sx={{ fontSize: 18 }} />
            </ActionIconButton>
          </span>
        </Tooltip>
        {hasGraph && onSwitchAbSlot && (
          <>
            <Divider
              orientation="vertical"
              flexItem
              sx={{ borderColor: "rgba(148, 163, 184, 0.14)", my: 0.75, mx: 0.25 }}
            />
            <Box
              role="group"
              aria-label="A/B Chain Compare"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                borderRadius: "8px",
                overflow: "hidden",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                bgcolor: "rgba(16, 37, 68, 0.72)",
                height: 36,
              }}
            >
              {(["A", "B"] as const).map((slot) => {
                const active = abSlot === slot;
                return (
                  <Tooltip
                    key={slot}
                    title={`Compare Slot ${slot} (tweak A vs B live)`}
                  >
                    <Button
                      size="small"
                      data-testid={`ab-slot-${slot.toLowerCase()}`}
                      onClick={() => onSwitchAbSlot(slot)}
                      sx={{
                        minWidth: 30,
                        height: "100%",
                        px: 1,
                        borderRadius: 0,
                        fontWeight: 800,
                        fontSize: "0.74rem",
                        color: active ? "#071122" : "#cbd5e1",
                        bgcolor: active ? "#ffd43b" : "transparent",
                        "&:hover": {
                          bgcolor: active ? "#ffea70" : "rgba(41, 121, 255, 0.18)",
                        },
                      }}
                    >
                      {slot}
                    </Button>
                  </Tooltip>
                );
              })}
              {onCopyAbSlot && (
                <Tooltip title={`Copy Slot ${abSlot} to ${abSlot === "A" ? "B" : "A"}`}>
                  <Button
                    size="small"
                    data-testid="ab-copy-button"
                    onClick={onCopyAbSlot}
                    sx={{
                      minWidth: 0,
                      height: "100%",
                      px: 1,
                      borderRadius: 0,
                      borderLeft: "1px solid rgba(147, 197, 253, 0.18)",
                      fontWeight: 700,
                      fontSize: "0.68rem",
                      textTransform: "none",
                      color: "#93c5fd",
                      "&:hover": {
                        bgcolor: "rgba(41, 121, 255, 0.18)",
                      },
                    }}
                  >
                    Copy
                  </Button>
                </Tooltip>
              )}
            </Box>
          </>
        )}
        <Divider
          orientation="vertical"
          flexItem
          sx={{ borderColor: "rgba(148, 163, 184, 0.14)", my: 0.75, mx: 0.25 }}
        />
        {isBuiltInDefault && !isBuiltInDefaultModified && (
          <Tooltip title="Save As Custom Copy (enter a new name)">
            <ActionIconButton
              onClick={saveGraph}
              data-testid="save-graph-button"
              aria-label="Save As Copy"
            >
              <SaveIcon sx={{ fontSize: 18 }} />
            </ActionIconButton>
          </Tooltip>
        )}
        <Tooltip title="New Graph">
          <ActionIconButton
            onClick={newGraph}
            data-testid="new-graph-button"
            aria-label="New Graph"
          >
            <AddIcon sx={{ fontSize: 20 }} />
          </ActionIconButton>
        </Tooltip>
        <Tooltip title="Export Preset (.ducks)">
          <ActionIconButton
            onClick={onExportGraph}
            data-testid="export-graph-button"
            aria-label="Export Graph"
          >
            <FileDownloadRoundedIcon sx={{ fontSize: 18 }} />
          </ActionIconButton>
        </Tooltip>
        <Tooltip title="Import Preset (.ducks)">
          <ActionIconButton
            onClick={handleImportClick}
            data-testid="import-graph-button"
            aria-label="Import Graph"
          >
            <FileUploadRoundedIcon sx={{ fontSize: 18 }} />
          </ActionIconButton>
        </Tooltip>
        <input
          ref={fileInputRef}
          type="file"
          accept=".ducks,.json"
          onChange={handleFileChange}
          style={{ display: "none" }}
          aria-label="Import preset file"
        />
        <Tooltip title="Share Graph JSON">
          <ActionIconButton
            onClick={onShareGraph}
            aria-label="Share Graph"
          >
            <ShareIcon sx={{ fontSize: 18 }} />
          </ActionIconButton>
        </Tooltip>
        {canPublish && !isBuiltInDefault && hasGraph && onTogglePublish && (
          <Tooltip
            title={
              isPublished
                ? "Published to Discover — click to make private"
                : "Publish this chain to Discover"
            }
          >
            <Button
              size="small"
              variant="outlined"
              data-testid="publish-graph-button"
              startIcon={
                isPublished ? (
                  <PublicRoundedIcon sx={{ fontSize: 15 }} />
                ) : (
                  <LockOutlinedIcon sx={{ fontSize: 15 }} />
                )
              }
              onClick={onTogglePublish}
              sx={{
                height: 36,
                px: 1.4,
                borderRadius: "8px",
                textTransform: "none",
                fontWeight: 700,
                fontSize: "0.74rem",
                whiteSpace: "nowrap",
                color: isPublished ? "#4ade80" : "#cbd5e1",
                borderColor: isPublished
                  ? alpha("#22c55e", 0.45)
                  : "rgba(147, 197, 253, 0.22)",
                bgcolor: isPublished
                  ? alpha("#22c55e", 0.12)
                  : "rgba(16, 37, 68, 0.72)",
                "&:hover": {
                  borderColor: isPublished ? "#4ade80" : "#60a5fa",
                  bgcolor: isPublished
                    ? alpha("#22c55e", 0.2)
                    : "rgba(41, 121, 255, 0.18)",
                },
              }}
            >
              {isPublished ? "Published" : "Publish"}
            </Button>
          </Tooltip>
        )}
        <Tooltip title={isBuiltInDefault ? "Built-in defaults cannot be deleted" : "Delete Graph"}>
          <span>
            <ActionIconButton
              onClick={onDelete}
              disabled={isBuiltInDefault}
              data-testid="delete-graph-button"
              aria-label="Delete Graph"
              sx={{
                "&:hover": {
                  color: "#fb7185",
                  bgcolor: alpha("#f43f5e", 0.16),
                  borderColor: alpha("#f43f5e", 0.45),
                },
              }}
            >
              <DeleteOutlineIcon sx={{ fontSize: 19 }} />
            </ActionIconButton>
          </span>
        </Tooltip>
      </Box>

      <Divider
        orientation="vertical"
        flexItem
        sx={{ borderColor: "rgba(148, 163, 184, 0.14)", my: 0.5 }}
      />

      {/* MIDI I/O toggle pill */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          pl: 1.25,
          pr: 0.5,
          height: 36,
          borderRadius: "999px",
          bgcolor: hasMidi ? alpha("#22c55e", 0.12) : "rgba(16, 37, 68, 0.72)",
          border: `1px solid ${
            hasMidi ? alpha("#22c55e", 0.4) : "rgba(147, 197, 253, 0.2)"
          }`,
          transition: "all 150ms ease",
        }}
      >
        <PianoIcon sx={{ fontSize: 16, color: hasMidi ? "#4ade80" : "#64748b" }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: "0.06em",
            fontSize: "0.7rem",
            color: hasMidi ? "#4ade80" : "#94a3b8",
            userSelect: "none",
          }}
        >
          MIDI I/O
        </Typography>
        <Switch
          size="small"
          checked={hasMidi}
          onChange={addOrRemoveMidi}
          data-testid="add-remove-midi-switch"
          sx={{
            "& .MuiSwitch-switchBase.Mui-checked": {
              color: "#22c55e",
            },
            "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
              backgroundColor: "#22c55e",
            },
            "& .MuiSwitch-track": {
              backgroundColor: "#334155",
            },
          }}
        />
      </Box>
    </ToolbarShell>
  );
};

export default GraphToolbar;
