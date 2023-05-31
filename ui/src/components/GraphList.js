import DeviceHubIcon from "@mui/icons-material/DeviceHub";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import WorkspacesIcon from "@mui/icons-material/Workspaces";
import {
  Box,
  ButtonGroup,
  Chip,
  List,
  ListItem,
  Paper,
  // Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  // alpha,
  styled,
} from "@mui/system";
import { Component } from "react";
import ButtonGroupIconButton from "../components/ButtonGroupIconButton";

// function ButtonGroupTooltip(props) {
//   const { disableElevation, fullWidth, variant, ...switchProps } = props;
//   return <Tooltip {...switchProps} />;
// }

// const StyledSwitch = styled(Switch)(({ theme }) => ({
//   "& .MuiSwitch-switchBase.Mui-checked": {
//     color: theme.palette.success.dark,
//     "&:hover": {
//       backgroundColor: alpha(
//         theme.palette.success.dark,
//         theme.palette.action.hoverOpacity
//       ),
//     },
//   },
//   "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
//     backgroundColor: theme.palette.success.dark,
//   },
// }));

const Subtitle = styled(Typography)(({ theme }) => ({
  color: theme.palette.grey[500],
}));

export default class GraphList extends Component {
  isRunning = (graph) => {
    return graph.graph.id === this.props.currentlyRunning;
  };
  onFavorite = (graph) => {};

  graphList = () => {
    return this.props.graphs.map((graph, i) => {
      return (
        <ListItem key={i}>
          <Paper
            sx={{
              padding: "10px",
              display: "flex",
              flexDirection: "row",
              flexGrow: 1,
              minHeight: "100px",
            }}
          >
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h5">{graph.name}</Typography>
              <Subtitle variant="subtitle2">by {graph.owner}</Subtitle>
              <Typography as="div">
                <Tooltip title="Nodes">
                  <Chip
                    avatar={<WorkspacesIcon />}
                    label={graph.graph.nodes.length}
                    variant="outlined"
                  />
                </Tooltip>
                <Tooltip title="Connections">
                  <Chip
                    avatar={<DeviceHubIcon />}
                    label={graph.graph.connections.length}
                    variant="outlined"
                  />
                </Tooltip>
              </Typography>
            </Box>
            <ButtonGroup>
              {/* <Button
                onClick={(e) => {
                  this.props.onEditGraph(graph);
                }}
              >
                Edit
              </Button> */}
              <ButtonGroupIconButton
                onClick={(e) => {
                  this.onFavorite(graph);
                }}
              >
                <StarBorderIcon />
              </ButtonGroupIconButton>
              {/* <ButtonGroupTooltip
                title={this.isRunning(graph) ? "Stop" : "Start"}
              >
                <StyledSwitch
                  checked={this.isRunning(graph)}
                  onChange={(e) => {
                    this.props.onToggleRun(graph);
                  }}
                  size="small"
                  color="default"
                  min={0.0}
                  max={1.0}
                />
              </ButtonGroupTooltip> */}
            </ButtonGroup>
          </Paper>
        </ListItem>
      );
    });
  };

  render() {
    return <List>{this.graphList()}</List>;
  }
}
