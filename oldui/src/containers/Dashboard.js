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
import { connect } from "react-redux";
import { withRouter } from "react-router";
import {
  setCurrentlyRunningGraph,
  setDashboardGraphs,
  setEditGraph,
} from "../actions";
import { protoToGraph } from "../components/graph/types";
import SpectrumAnalyzer from "../components/SpectrumAnalyzer";
import { withServices } from "../providers/serviceContext";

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
class Dashboard extends Component {
  listGraphs = async () => {
    let response = await this.props.services.audio.ListGraphs();
    this.props.setDashboardGraphs(response.graphs);
  };
  toggleRun = async (graph) => {
    if (!this.props.ducks.isRunning) {
      return;
    }

    if (this.isRunning(graph)) {
      await this.props.services.audio.StopGraph();
      this.props.setCurrentlyRunningGraph("");
      return;
    }

    await this.props.services.audio.CreateGraph({ graph });
    await this.props.services.audio.EnableGraph({ graph: { id: graph.id } });

    this.props.setCurrentlyRunningGraph(graph.id);
  };
  isRunning = (graph) => {
    return graph.id === this.props.dashboard.currentlyRunning;
  };
  edit = (graph) => {
    this.props.setEditGraph(protoToGraph(graph));
    this.props.history.push("/graph");
  };
  onGainChanged = (e, value) => {
    if (!this.isRunningAndGraphSelected()) {
      return;
    }

    let floatVal;
    if (value === 0) {
      floatVal = value;
    }
    floatVal = value / 100;

    this.props.services.audio.SetMasterGain(floatVal);
  };
  isRunningAndGraphSelected = () => {
    return (
      this.props.ducks.isRunning && this.props.dashboard.currentlyRunning !== ""
    );
  };
  graphList = () => {
    return this.props.dashboard.graphs.map((graph, i) => {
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
                  this.edit(graph);
                }}
              >
                Edit
              </Button>
              <ButtonGroupTooltip
                title={this.isRunning(graph) ? "Stop" : "Start"}
              >
                <StyledSwitch
                  disabled={!this.props.ducks.isRunning}
                  data-testid={"toggle-run-" + i}
                  checked={this.isRunning(graph)}
                  onChange={(e) => {
                    this.toggleRun(graph);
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
  render() {
    return (
      <StyledDashboard>
        <SpectrumAnalyzer
          ducks={this.props.services.audio}
          isRunning={this.props.ducks.isRunning}
          currentAudioDevice={this.props.ducks.currentAudioDevice}
          debug={this.props.ducks.debug}
        />
        <Button data-testid="list-graphs" onClick={this.listGraphs}>
          List Graphs
        </Button>
        <StyledBottom>
          <StyledList>{this.graphList()}</StyledList>
          <Box>
            <Slider
              data-testid="volume-slider"
              aria-label="Gain"
              orientation="vertical"
              defaultValue={50}
              onChangeCommitted={this.onGainChanged}
              disabled={!this.isRunningAndGraphSelected()}
            />
          </Box>
        </StyledBottom>
      </StyledDashboard>
    );
  }
}

const mapDispatchToProps = {
  setEditGraph,
  setCurrentlyRunningGraph,
  setDashboardGraphs,
};
const mapStateToProps = (state) => {
  return { dashboard: state.dashboard, ducks: state.ducks };
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withRouter(withServices(Dashboard)));
