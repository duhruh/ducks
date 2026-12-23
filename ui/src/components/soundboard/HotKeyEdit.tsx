import CancelIcon from "@mui/icons-material/Cancel";
import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import { IconButton, InputBase, Paper, Typography } from "@mui/material";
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
}

const HotKeyEdit = ({
  name,
  currentKeyMap,
  currentBinding,
  onAddKeyBinding,
  onRemoveKeyBinding,
  helperText = "",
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

  return (
    <>
      <Paper
        sx={{
          p: "2px 4px",
          display: "flex",
          alignItems: "center",
          minWidth: 200,
          maxWidth: 200,
        }}
      >
        <InputBase
          placeholder="Key"
          sx={{ ml: 1, flex: 1 }}
          disabled
          value={isRecording ? "Press keys..." : currentBinding.sequence}
        />
        <IconButton
          aria-label="edit-keybinding"
          onClick={() => setIsRecording((prev) => !prev)}
          data-testid="record-keybinding-button"
        >
          {isRecording ? (
            <FiberManualRecordIcon color="error" />
          ) : (
            <KeyboardIcon />
          )}
        </IconButton>
        <IconButton
          aria-label="delete-keybinding"
          onClick={() => onRemoveKeyBinding(currentBinding)}
          data-testid="delete-keybinding-button"
        >
          <CancelIcon />
        </IconButton>
      </Paper>
      {helperText !== "" && (
        <Typography
          variant="caption"
          display="block"
          gutterBottom
          data-testid="keybinding-helper-text"
        >
          {helperText}
        </Typography>
      )}
    </>
  );
};

export default HotKeyEdit;
