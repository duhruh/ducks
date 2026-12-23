import SearchIcon from "@mui/icons-material/Search";
import SyncIcon from "@mui/icons-material/Sync";
import { Box, Divider, InputBase, List, ListItem, Paper } from "@mui/material";
import IconButton from "@mui/material/IconButton";
import { alpha, styled } from "@mui/material/styles";
import { useState, type DragEvent } from "react";
import type { PluginState } from "../reducers/plugins";
import type { PluginInfo } from "../types/models";

const StyledSearchPaper = styled(Paper)(({ theme }) => ({
  "&.MuiPaper-elevation1": {
    boxShadow:
      `0px 2px 1px -1px ${alpha(theme.palette.common.black, 0.2)}, ` +
      `0px 1px 1px 0px ${alpha(theme.palette.common.black, 0.14)}, ` +
      `0px 1px 1px 0px ${alpha(theme.palette.common.black, 0.12)}`,
  },
  padding: "2px 4px",
  display: "flex",
  alignItems: "center",
  width: 320,
  borderRadius: 0,
}));

const StyledList = styled(List)({
  "& > *": {
    cursor: "grab",
  },
});

const StyledPluginList = styled(Paper)({
  padding: "5px 0",
  height: "100%",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
});

export interface PluginListProps {
  plugins: PluginState;
  onDragPlugin: (event: DragEvent<HTMLLIElement>, plugin: PluginInfo) => void;
  setPluginFilter: (filter: string) => void;
  refreshPlugins: () => void;
}

const PluginList = ({
  plugins,
  onDragPlugin,
  setPluginFilter,
  refreshPlugins,
}: PluginListProps) => {
  const [elevated, setElevated] = useState(false);

  const filtered =
    plugins.filter.trim() === ""
      ? plugins.plugins
      : plugins.plugins.filter((x) =>
          x.descriptiveName.toLowerCase().includes(plugins.filter.toLowerCase())
        );

  return (
    <StyledPluginList>
      <StyledSearchPaper elevation={elevated || plugins.elevatedSearch ? 1 : 0}>
        <InputBase
          sx={{ ml: 1, flex: 1 }}
          placeholder="Search Plugins"
          value={plugins.filter}
          onChange={(e) => setPluginFilter(e.target.value)}
          inputProps={{ "aria-label": "search plugins" }}
          data-testid="filter-plugins-textbox"
        />
        <IconButton sx={{ p: "10px" }} aria-label="search">
          <SearchIcon />
        </IconButton>
        <Divider sx={{ height: 28, m: 0.5 }} orientation="vertical" />
        <IconButton
          sx={{ p: "10px" }}
          onClick={refreshPlugins}
          aria-label="refresh plugins"
        >
          <SyncIcon />
        </IconButton>
      </StyledSearchPaper>
      <Box
        sx={{ overflowY: "auto", flexGrow: 1 }}
        onScroll={(e) => setElevated(e.currentTarget.scrollTop > 0)}
      >
        <StyledList>
          {filtered.map((plugin, i) => (
            <ListItem
              key={plugin.name || i}
              draggable
              onDragStart={(event) => onDragPlugin(event, plugin)}
              data-testid={`draggable-plugin-${i}`}
            >
              {plugin.descriptiveName}
            </ListItem>
          ))}
        </StyledList>
      </Box>
    </StyledPluginList>
  );
};

export default PluginList;
