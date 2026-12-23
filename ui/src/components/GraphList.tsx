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
  Tooltip,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import type { OwnedGraph } from "../types/models";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const Subtitle = styled(Typography)(({ theme }) => ({
  color: theme.palette.grey[500],
}));

export interface GraphListProps {
  graphs: OwnedGraph[];
  onFavorite?: (graph: OwnedGraph) => void;
}

const GraphList = ({ graphs, onFavorite }: GraphListProps) => {
  return (
    <List>
      {graphs.map((graph, i) => (
        <ListItem key={graph.uuid ?? i}>
          <Paper
            sx={{
              padding: "10px",
              display: "flex",
              flexDirection: "row",
              flexGrow: 1,
              minHeight: "100px",
              alignItems: "center",
            }}
          >
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h5">{graph.name || graph.graph?.id}</Typography>
              {graph.owner && (
                <Subtitle variant="subtitle2">by {graph.owner}</Subtitle>
              )}
              <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
                <Tooltip title="Nodes">
                  <Chip
                    avatar={<WorkspacesIcon />}
                    label={graph.graph?.nodes?.length ?? 0}
                    variant="outlined"
                  />
                </Tooltip>
                <Tooltip title="Connections">
                  <Chip
                    avatar={<DeviceHubIcon />}
                    label={graph.graph?.connections?.length ?? 0}
                    variant="outlined"
                  />
                </Tooltip>
              </Box>
            </Box>
            <ButtonGroup>
              <ButtonGroupIconButton
                aria-label="favorite"
                title="Favorite"
                onClick={() => onFavorite?.(graph)}
              >
                <StarBorderIcon />
              </ButtonGroupIconButton>
            </ButtonGroup>
          </Paper>
        </ListItem>
      ))}
    </List>
  );
};

export default GraphList;
