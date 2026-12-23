import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SaveIcon from "@mui/icons-material/Save";
import ShareIcon from "@mui/icons-material/Share";
import {
  Box,
  ButtonGroup,
  FormControlLabel,
  FormGroup,
  Switch,
  TextField,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const StyledGraphToolbar = styled(Box)({
  display: "flex",
  flexFlow: "row",
  gap: "50px",
  alignItems: "center",
});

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

export interface GraphToolbarProps {
  name: string;
  onNameChange: (name: string) => void;
  newGraph: () => void;
  onDelete: () => void;
  saveGraph: () => void;
  runGraph: () => void;
  hasMidi: boolean;
  addOrRemoveMidi: () => void;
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
        id="graph-name-input"
        label="Name"
        variant="outlined"
        size="small"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        sx={{ flexGrow: 1, maxWidth: "300px" }}
      />
      <ButtonGroup variant="contained">
        <ButtonGroupIconButton
          onClick={newGraph}
          data-testid="new-graph-button"
          title="New Graph"
        >
          <AddIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          onClick={onDelete}
          data-testid="delete-graph-button"
          title="Delete Graph"
        >
          <DeleteIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          onClick={saveGraph}
          data-testid="save-graph-button"
          title="Save Graph"
        >
          <SaveIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton title="Share Graph">
          <ShareIcon />
        </ButtonGroupIconButton>
        <ButtonGroupIconButton
          onClick={runGraph}
          data-testid="run-graph-button"
          title="Run Graph"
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
};

export default GraphToolbar;
