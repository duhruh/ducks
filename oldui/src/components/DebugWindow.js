import { Button, Container, Grid, Paper, Typography } from "@mui/material";
import { Box, styled } from "@mui/system";
import { Component } from "react";
import { services } from "../services/configureServices";

const StyledDebugWindow = styled(Paper)(({ theme }) => ({
  width: "250px",
  height: "200px",
  position: "absolute",
  right: "10px",
  bottom: "10px",
}));
export default class DebugWindow extends Component {
  state = {
    windowPosition: { x: 0, y: 0 },
  };
  getPosition = () => {
    let pos = this.props.windowService.getPosition();
    this.setState({ windowPosition: { x: pos[0], y: pos[1] } });
  };
  removeAllKeybindings = () => {
    services.keybinding.unregisterAllKeybindings();
  };
  triggerKeyevent = () => {
    // document.dispatchEvent()
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "1",
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
      })
    );
  };
  render() {
    return (
      <StyledDebugWindow elevation={3} data-testid="debug-window">
        <Container>
          <Box sx={{ flexGrow: 1 }}>
            <Grid container spacing={2} sx={{ marginTop: 0 }}>
              <Grid item xs={6}>
                <Button
                  variant="outlined"
                  onClick={this.getPosition}
                  data-testid="get-position-button"
                >
                  Position
                </Button>
              </Grid>
              <Grid item xs={6}>
                <Typography data-testid="window-position-x">
                  X: {this.state.windowPosition.x}
                </Typography>
                <Typography data-testid="window-position-y">
                  Y: {this.state.windowPosition.y}
                </Typography>
              </Grid>
            </Grid>
          </Box>
          <Button onClick={this.removeAllKeybindings}>Clear Keybindings</Button>
          <Button onClick={this.triggerKeyevent}>Trigger Keybindings</Button>
        </Container>
      </StyledDebugWindow>
    );
  }
}
