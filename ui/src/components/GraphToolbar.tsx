import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SaveIcon from "@mui/icons-material/Save";
import ShareIcon from "@mui/icons-material/Share";
import {
  ButtonGroup,
  FormControlLabel,
  FormGroup,
  Switch,
  TextField,
} from "@mui/material";
import { alpha, Box, styled } from "@mui/system";
import { Component } from "react";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const StyledGraphToolbar = styled(Box)((theme) => ({
  display: "flex",
  flexFlow: "row",
  gap: "50px",
}));

const GreenSwitch = styled(Switch)(({ theme }) => ({
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: theme.palette.success.main,
    "&:hover": {
      backgroundColor: alpha(
        theme.palette.success.main,
        theme.palette.action.hoverOpacity
      ),
    },
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: theme.palette.success.main,
  },
}));

interface GraphToolbarProps {
  name: string;
  onNameChange: Function;
  newGraph: Function;
  onDelete: Function;
  saveGraph: Function;
  runGraph: Function;
  hasMidi: boolean;
  addOrRemoveMidi: Function;
}
const GraphToolbar = ({
  name,
  onNameChange,
  newGraph,
  onDelete,
  saveGraph,
  runGraph,
  hasMidi,
  addOrRemoveMidi,
}: GraphToolbarProps) => {

  return (
    <StyledGraphToolbar>
      <TextField
        data-testid="graph-name"
        id="outlined-basic"
        label="Name"
        variant="outlined"
        size="small"
        value={name}
        onChange={(e) => {
          onNameChange(e.target.value);
        }}
        sx={{ flexGrow: 1, maxWidth: "300px" }}
      />
      <ButtonGroup variant="contained">
        <ButtonGroupIconButton
          onClick={newGraph}
          data-testid="new-graph-button"
        >
          <AddIcon />
        </ButtonGroupIconButton>

        <ButtonGroupIconButton
          onClick={onDelete}
          data-testid="delete-graph-button"
        >
          <DeleteIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          onClick={saveGraph}
          data-testid="save-graph-button"
        >
          <SaveIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton>
          <ShareIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          onClick={runGraph}
          data-testid="run-graph-button"
        >
          <PlayArrowIcon />
        </ButtonGroupIconButton>
      </ButtonGroup>

      <FormGroup>
        <FormControlLabel
          control={
            <GreenSwitch
              checked={hasMidi}
              onChange={addOrRemoveMidi}
              data-testid="add-remove-midi-switch"
            />
          }
          label="Midi"
        />
      </FormGroup>
    </StyledGraphToolbar>
  );
}

export default GraphToolbar;