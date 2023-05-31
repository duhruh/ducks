import CancelIcon from "@mui/icons-material/Cancel";
import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import { IconButton, InputBase, Paper, Typography } from "@mui/material";
import { useState } from "react";
import { cloneKeyboardEvent } from "../../core/utils";
import { doesKeyBindingExist, recordKeyCombinationWithEvents } from "./utils";

const HotKeyEdit = ({
  currentKeyMap,
  currentBinding,
  onAddKeyBinding,
  helperText,
  name,
  onRemoveKeyBinding,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  // const [stopFunction, setStopFunction] = useState(() => {
  //   console.log("nothing");
  // });

  const record = () => {
    setIsRecording(true);

    recordKeyCombinationWithEvents((recorded, keyEvents) => {
      setIsRecording(false);
      let newBinding = {
        name: name,
        sequence: recorded.id,
        events: keyEvents.map(cloneKeyboardEvent),
      };
      console.log("Recorded", newBinding);

      if (doesKeyBindingExist(currentKeyMap, recorded.id)) {
        return;
      }
      onAddKeyBinding(newBinding);
    });
  };

  const removeKeyBinding = () => {
    onRemoveKeyBinding(currentBinding);
  };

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
          value={currentBinding.sequence}
        />

        <IconButton
          aria-label="edit-keybinding"
          onClick={record}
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
          onClick={removeKeyBinding}
          data-testid="delete-keybinding-button"
        >
          <CancelIcon />
        </IconButton>
      </Paper>
      {helperText === "" ? null : (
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
