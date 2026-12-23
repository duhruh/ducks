import CloseIcon from "@mui/icons-material/Close";
import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useState } from "react";
import { cloneKeyboardEvent } from "../../core/utils";
import type { KeyBinding, SerializedKeyEvent } from "../../types/models";
import { doesKeyBindingExist, formatKeySequence } from "./utils";

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

export interface HotKeyEditProps {
  name: string;
  currentKeyMap: Record<string, KeyBinding>;
  currentBinding: KeyBinding;
  onAddKeyBinding: (binding: KeyBinding) => void;
  onRemoveKeyBinding: (binding: KeyBinding) => void;
  helperText?: string;
  compact?: boolean;
}

const HotKeyEdit = ({
  name,
  currentKeyMap,
  currentBinding,
  onAddKeyBinding,
  onRemoveKeyBinding,
  helperText = "",
  compact = false,
}: HotKeyEditProps) => {
  const [isRecording, setIsRecording] = useState(false);

  useEffect(() => {
    if (!isRecording) {
      return;
    }

    const captured: SerializedKeyEvent[] = [];

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.repeat) {
        return;
      }

      if (event.key === "Escape") {
        setIsRecording(false);
        return;
      }

      const serialized = cloneKeyboardEvent(event);
      if (!captured.some((e) => e.code === serialized.code)) {
        captured.push(serialized);
      }

      if (!MODIFIER_KEYS.has(event.key)) {
        const sequence = formatKeySequence(captured);
        setIsRecording(false);
        if (sequence && !doesKeyBindingExist(currentKeyMap, sequence)) {
          onAddKeyBinding({
            name,
            sequence,
            events: captured,
          });
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isRecording, currentKeyMap, name, onAddKeyBinding]);

  const hasBinding = Boolean(currentBinding.sequence);

  return (
    <Box sx={{ display: "inline-flex", flexDirection: "column", gap: 0.4 }}>
      <Box
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.5,
          px: compact ? 0.75 : 1,
          height: compact ? 28 : 34,
          borderRadius: "7px",
          background: isRecording ? alpha("#f43f5e", 0.14) : "#0c1322",
          border: `1px solid ${
            isRecording
              ? alpha("#f43f5e", 0.6)
              : hasBinding
              ? "rgba(96, 165, 250, 0.35)"
              : "rgba(148, 163, 184, 0.18)"
          }`,
          boxShadow: isRecording
            ? `0 0 12px ${alpha("#f43f5e", 0.25)}`
            : "inset 0 -2px 0 rgba(2, 6, 23, 0.65)",
          transition: "all 140ms ease",
        }}
      >
        <Box
          component="button"
          type="button"
          onClick={() => setIsRecording((prev) => !prev)}
          data-testid="record-keybinding-button"
          aria-label="edit-keybinding"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.6,
            border: 0,
            background: "transparent",
            color: isRecording
              ? "#fb7185"
              : hasBinding
              ? "#ffd43b"
              : "#64748b",
            cursor: "pointer",
            padding: 0,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: compact ? "0.7rem" : "0.76rem",
            fontWeight: 700,
            letterSpacing: "0.04em",
            whiteSpace: "nowrap",
          }}
        >
          {isRecording ? (
            <FiberManualRecordIcon sx={{ fontSize: 13, color: "#f43f5e" }} />
          ) : (
            <KeyboardIcon sx={{ fontSize: 14, color: hasBinding ? "#60a5fa" : "#64748b" }} />
          )}
          <span>
            {isRecording
              ? "Press key..."
              : hasBinding
              ? currentBinding.sequence.toUpperCase()
              : "Set key"}
          </span>
        </Box>

        <Tooltip title="Clear hotkey">
          <IconButton
            size="small"
            aria-label="delete-keybinding"
            onClick={() => onRemoveKeyBinding(currentBinding)}
            data-testid="delete-keybinding-button"
            disabled={!hasBinding && !isRecording}
            sx={{
              p: 0.2,
              ml: 0.25,
              color: hasBinding ? "#94a3b8" : "#334155",
              "&:hover": {
                color: "#fb7185",
                bgcolor: alpha("#f43f5e", 0.14),
              },
            }}
          >
            <CloseIcon sx={{ fontSize: 13 }} />
          </IconButton>
        </Tooltip>
      </Box>

      {helperText !== "" && (
        <Typography
          variant="caption"
          data-testid="keybinding-helper-text"
          sx={{ color: "#94a3b8", fontSize: "0.66rem", lineHeight: 1.2, mt: 0.15 }}
        >
          {helperText}
        </Typography>
      )}
    </Box>
  );
};

export default HotKeyEdit;
