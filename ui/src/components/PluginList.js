import SearchIcon from "@mui/icons-material/Search";
import SyncIcon from "@mui/icons-material/Sync";
import { Divider, InputBase, List, ListItem, Paper } from "@mui/material";
import IconButton from "@mui/material/IconButton";
import { styled } from "@mui/material/styles";
import { alpha } from "@mui/system";
import { Component } from "react";
// import Scrollbars from "react-custom-scrollbars";

const Scrollbars = styled(`div`);
const StyledSearchPaper = styled(Paper)(({ theme }) => ({
  "&.MuiPaper-elevation1": {
    boxShadow:
      "0px 2px 1px -1px " +
      alpha(theme.palette.common.black, 0.2) +
      ", 0px 1px 1px 0px " +
      alpha(theme.palette.common.black, 0.14) +
      ", 0px 1px 1px 0px " +
      alpha(theme.palette.common.black, 0.12),
  },
  p: "2px 4px",
  display: "flex",
  alignItems: "center",
  width: 400,
  borderRadius: 0,
}));
const StyledList = styled(List)(({ theme }) => ({
  "& > *": {
    cursor: "grab",
  },
}));

const StyledPluginList = styled(Paper)(({ theme }) => ({
  padding: "5px 0",
  height: "100%",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
}));
export default class PluginList extends Component {
  state = {
    elevated: false,
  };
  generatePlugins = () => {
    let plugins = this.props.plugins.plugins;
    if (this.props.plugins.filter !== "") {
      plugins = this.props.plugins.plugins.filter((x) =>
        x.descriptiveName
          .toLowerCase()
          .includes(this.props.plugins.filter.toLowerCase())
      );
    }
    const onDragPlugin = this.props.onDragPlugin;
    return plugins.map((plugin, i) => {
      return (
        <ListItem
          key={i}
          onDragStart={(event) => onDragPlugin(event, plugin)}
          data-testid={"draggable-plugin-" + i}
        >
          {plugin.descriptiveName}
        </ListItem>
      );
    });
  };
  onScroll = (event) => {
    if (event.srcElement.scrollTop === 0) {
      this.setState({ elevated: false });
    } else {
      this.setState({ elevated: true });
    }
  };
  filterPlugins = (e) => {
    this.props.setPluginFilter(e.target.value);
  };
  render() {
    return (
      <StyledPluginList>
        <StyledSearchPaper
          elevation={this.props.plugins.elevatedSearch ? 1 : 0}
        >
          <InputBase
            sx={{ ml: 1, flex: 1 }}
            placeholder="Search Plugins"
            defaultValue={this.props.plugins.filter}
            onChange={this.filterPlugins}
            inputProps={{ "aria-label": "search plugins" }}
            data-testid="filter-plugins-textbox"
          />
          <IconButton sx={{ p: "10px" }} aria-label="search">
            <SearchIcon />
          </IconButton>
          <Divider sx={{ height: 28, m: 0.5 }} orientation="vertical" />
          <IconButton
            sx={{ p: "10px" }}
            onClick={this.props.refreshPlugins}
            aria-label="directions"
          >
            <SyncIcon />
          </IconButton>
        </StyledSearchPaper>
        <Scrollbars autoHide={true} onScroll={this.onScroll}>
          <StyledList>{this.generatePlugins()}</StyledList>
        </Scrollbars>
      </StyledPluginList>
    );
  }
}
