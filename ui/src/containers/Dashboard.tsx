import DeviceHubIcon from "@mui/icons-material/DeviceHub";
import WorkspacesIcon from "@mui/icons-material/Workspaces";
import {
  Box,
  Button,
  ButtonGroup,
  Chip,
  List,
  ListItem,
  Paper,
  Slider,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import Container from "@mui/material/Container";
import { alpha, styled } from "@mui/system";
import { Component } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, selectDashboard, selectDucks } from "../store/hooks";
import { useSelector, shallowEqual } from "react-redux";
import { listGraphs, createAndEnable, stopGraph } from "../reducers/dashboard";
import { setEditGraph } from "../reducers/graph";
import { setMasterGain } from "../reducers/ducks";
import { protoToGraph } from "../components/graph/types";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
// import { withServices } from "../providers/serviceContext";

function ButtonGroupTooltip(props) {
  const { disableElevation, fullWidth, variant, ...switchProps } = props;
  return <Tooltip {...switchProps} />;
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

const StyledDashboard = styled(Container)(({ theme }) => ({
  // height: "100%",
  display: "flex",
  flexDirection: "column",
}));
const StyledList = styled(List)(({ theme }) => ({
  flexGrow: 1,
}));
const StyledBottom = styled(Box)(({ theme }) => ({
  display: "flex",
  flexDirection: "row",
  flexGrow: 1,
}));

const Dashboard = () => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const listGraphs = async () => {
    dispatch(listGraphs());
  };
  const toggleRun = async (graph) => {
    if (!ducks.isRunning) {
      return;
    }

    if (isRunning(graph)) {
      dispatch(stopGraph());
      return;
    }
    dispatch(createAndEnable(graph));
  };
  const isRunning = (graph) => {
    return graph.id === dashboard.currentlyRunning;
  };
  const edit = (graph) => {
    dispatch(setEditGraph(protoToGraph(graph)));
    // this.props.setEditGraph(protoToGraph(graph));
    navigate("/graph");
  };
  const onGainChanged = (e, value) => {
    if (!isRunningAndGraphSelected()) {
      return;
    }

    let floatVal;
    if (value === 0) {
      floatVal = value;
    }
    floatVal = value / 100;
    dispatch(setMasterGain(floatVal));
  };
  const isRunningAndGraphSelected = () => {
    return ducks.isRunning && dashboard.currentlyRunning !== "";
  };
  const graphList = () => {
    return dashboard.graphs.map((graph, i) => {
      return (
        <ListItem key={i}>
          <Paper
            sx={{
              padding: "10px",
              display: "flex",
              flexDirection: "row",
              flexGrow: 1,
            }}
          >
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h5">{graph.id}</Typography>
              <Typography as="div">
                <Tooltip title="Nodes">
                  <Chip
                    avatar={<WorkspacesIcon />}
                    label={graph.nodes.length}
                    variant="outlined"
                  />
                </Tooltip>
                <Tooltip title="Connections">
                  <Chip
                    avatar={<DeviceHubIcon />}
                    label={graph.connections.length}
                    variant="outlined"
                  />
                </Tooltip>
              </Typography>
            </Box>
            <ButtonGroup>
              <Button
                data-testid={"edit-graph-" + i}
                onClick={(e) => {
                  edit(graph);
                }}
              >
                Edit
              </Button>
              <ButtonGroupTooltip title={isRunning(graph) ? "Stop" : "Start"}>
                <StyledSwitch
                  disabled={!ducks.isRunning}
                  data-testid={"toggle-run-" + i}
                  checked={isRunning(graph)}
                  onChange={(e) => {
                    toggleRun(graph);
                  }}
                  size="small"
                  color="default"
                  min={0.0}
                  max={1.0}
                />
              </ButtonGroupTooltip>
            </ButtonGroup>
          </Paper>
        </ListItem>
      );
    });
  };
  const fakeAudio = {
    registerStreamCallbacks: Function.prototype,
    SpectrumAnalyserStop: Function.prototype,
  };
  return (
    <StyledDashboard>
      <SpectrumAnalyzer
        ducks={fakeAudio}
        isRunning={ducks.isRunning}
        currentAudioDevice={ducks.currentAudioDevice}
        debug={ducks.debug}
      />
      <Button data-testid="list-graphs" onClick={listGraphs}>
        List Graphs
      </Button>
      <StyledBottom>
        <StyledList>{graphList()}</StyledList>
        <Box>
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
