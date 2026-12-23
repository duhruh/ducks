import DeviceHubIcon from "@mui/icons-material/DeviceHub";
import WorkspacesIcon from "@mui/icons-material/Workspaces";
import {
  Box,
  Button,
  ButtonGroup,
  Chip,
  Container,
  List,
  ListItem,
  Paper,
  Slider,
  Switch,
  Tooltip,
  Typography,
  type TooltipProps,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { shallowEqual, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
import {
  createAndEnable,
  fetchGraphs,
  stopGraph,
} from "../reducers/dashboard";
import { setMasterGain } from "../reducers/ducks";
import { setEditGraph } from "../reducers/graph";
import { services } from "../store";
import {
  selectDashboard,
  selectDucks,
  useAppDispatch,
} from "../store/hooks";
import type { AudioGraphProto } from "../types/models";

function ButtonGroupTooltip(
  props: TooltipProps & { disableElevation?: boolean; fullWidth?: boolean; variant?: string }
) {
  const { disableElevation: _d, fullWidth: _f, variant: _v, ...tooltipProps } = props;
  void _d;
  void _f;
  void _v;
  return <Tooltip {...tooltipProps} />;
}

const StyledSwitch = styled(Switch)(({ theme }) => ({
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: theme.palette.success.dark,
    "&:hover": {
      backgroundColor: alpha(
        theme.palette.success.dark,
        theme.palette.action.hoverOpacity
      ),
    },
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: theme.palette.success.dark,
  },
}));

const StyledDashboard = styled(Container)({
  display: "flex",
  flexDirection: "column",
  paddingTop: "16px",
  paddingBottom: "16px",
  height: "100%",
});

const StyledList = styled(List)({
  flexGrow: 1,
});

const StyledBottom = styled(Box)({
  display: "flex",
  flexDirection: "row",
  flexGrow: 1,
  gap: "16px",
  marginTop: "16px",
});

const Dashboard = () => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const handleListGraphs = () => {
    void dispatch(fetchGraphs());
  };

  const isGraphRunning = (graph: AudioGraphProto) =>
    graph.id === dashboard.currentlyRunning;

  const isRunningAndGraphSelected = () =>
    ducks.isRunning && dashboard.currentlyRunning !== "";

  const toggleRun = (graph: AudioGraphProto) => {
    if (!ducks.isRunning) {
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

  const onGainChanged = (_e: unknown, value: number | number[]) => {
    if (!isRunningAndGraphSelected()) {
      return;
    }
    const numeric = Array.isArray(value) ? value[0] : value;
    const floatVal = numeric === 0 ? 0 : numeric / 100;
    void dispatch(setMasterGain(floatVal));
  };

  return (
    <StyledDashboard>
      <SpectrumAnalyzer
        audio={services.audio}
        isRunning={ducks.isRunning}
        currentAudioDevice={ducks.currentAudioDevice}
        debug={ducks.debug}
      />
      <Box sx={{ mt: 2 }}>
        <Button data-testid="list-graphs" onClick={handleListGraphs}>
          List Graphs
        </Button>
      </Box>
      <StyledBottom>
        <StyledList>
          {dashboard.graphs.map((graph, i) => (
            <ListItem key={graph.id || i} disablePadding sx={{ mb: 1 }}>
              <Paper
                sx={{
                  padding: "10px",
                  display: "flex",
                  flexDirection: "row",
                  flexGrow: 1,
                  alignItems: "center",
                }}
              >
                <Box sx={{ flexGrow: 1 }}>
                  <Typography variant="h5">{graph.id}</Typography>
                  <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
                    <Tooltip title="Nodes">
                      <Chip
                        avatar={<WorkspacesIcon />}
                        label={graph.nodes?.length ?? 0}
                        variant="outlined"
                      />
                    </Tooltip>
                    <Tooltip title="Connections">
                      <Chip
                        avatar={<DeviceHubIcon />}
                        label={graph.connections?.length ?? 0}
                        variant="outlined"
                      />
                    </Tooltip>
                  </Box>
                </Box>
                <ButtonGroup>
                  <Button
                    data-testid={`edit-graph-${i}`}
                    onClick={() => editGraph(graph)}
                  >
                    Edit
                  </Button>
                  <ButtonGroupTooltip title={isGraphRunning(graph) ? "Stop" : "Start"}>
                    <span>
                      <StyledSwitch
                        disabled={!ducks.isRunning}
                        data-testid={`toggle-run-${i}`}
                        checked={isGraphRunning(graph)}
                        onChange={() => toggleRun(graph)}
                        size="small"
                        color="default"
                      />
                    </span>
                  </ButtonGroupTooltip>
                </ButtonGroup>
              </Paper>
            </ListItem>
          ))}
        </StyledList>
        <Box sx={{ py: 2 }}>
          <Slider
            data-testid="volume-slider"
            aria-label="Gain"
            orientation="vertical"
            defaultValue={50}
            onChangeCommitted={onGainChanged}
            disabled={!isRunningAndGraphSelected()}
          />
        </Box>
      </StyledBottom>
    </StyledDashboard>
  );
};

export default Dashboard;
