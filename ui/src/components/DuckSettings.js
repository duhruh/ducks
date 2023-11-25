import DeleteIcon from "@mui/icons-material/Delete";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import ReplayIcon from "@mui/icons-material/Replay";
import StopIcon from "@mui/icons-material/Stop";
import {
  Button,
  ButtonGroup,
  CardHeader,
  Container,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import TableContainer from "@mui/material/TableContainer";
import { styled } from "@mui/material/styles";
import { Component } from "react";
// import { Scrollbars } from "react-custom-scrollbars";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const Scrollbars = styled(`div`);

const StyledCard = styled(Card)(({ theme }) => ({
  border: 0,
  boxShadow: "none",
}));

// const ScrollContainer = styled(Container)(({ theme }) => ({
//   overflowY: "scroll",
// }));
export default class DuckSettings extends Component {
  restart = () => {
    this.props.onRestart();
  };
  start = () => {
    this.props.updateProcessConfig(
      this.props.settings.ducks.exe,
      this.props.settings.ducks.configPath
    );
    this.props.onStart();
  };
  stop = () => {
    this.props.onStop();
  };

  generateLogBody = () => {
    if (!this.props.ducks.isStarted) {
      return <Typography>Server not running...</Typography>;
    }

    return (
      <Scrollbars style={{ height: 440 }} autoHide={true}>
        <TableContainer>
          <Table size="small" aria-label="a dense table">
            <TableBody className="WTFISTHIS">
              {this.props.settings.ducks.logs.map((e, i) => {
                return (
                  <TableRow key={i}>
                    <TableCell>{e}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Scrollbars>
    );
  };
  updateDucksConfig = () => {
    this.props.updateProcessConfig(
      this.props.settings.ducks.exe,
      this.props.settings.ducks.configPath
    );

    if (this.props.ducks.isRunning) {
      this.props.initializeClient(this.props.settings.ducks.endpoints.audio);
    }
  };
  render() {
    return (
      <Scrollbars autoHide={true}>
        <Container maxWidth="md" sx={{ paddingBottom: "40px" }}>
          <Button
            variant="outlined"
            color="primary"
            onClick={this.updateDucksConfig}
            data-testid="save-ducks-config-button"
          >
            Save
          </Button>

          <StyledCard sx={{ minWidth: 275 }}>
            <CardContent>
              <Typography variant="h6">Server</Typography>
              <Typography paragraph={true}>
                This is the path to the Ducks server executable from here you
                can restart and start the Ducks server.
              </Typography>
              <TextField
                id="ducks-exe-path"
                label="Ducks path"
                placeholder="Path to Duck executable"
                data-testid="ducks-exe-path"
                variant="outlined"
                fullWidth={true}
                onChange={(e) => this.props.onSetExe(e.target.value)}
                value={this.props.settings.ducks.exe}
              />
            </CardContent>
          </StyledCard>

          <StyledCard sx={{ minWidth: 275 }}>
            <CardContent>
              <Typography variant="h6">Config</Typography>
              <Typography paragraph={true}>
                The path to the ducks configuration file.
              </Typography>
              <TextField
                id="ducks-exe-config-path"
                data-testid="ducks-exe-config-path"
                label="Config path"
                variant="outlined"
                fullWidth={true}
                onChange={(e) => this.props.onSetConfigPath(e.target.value)}
                value={this.props.settings.ducks.configPath}
              />
            </CardContent>
          </StyledCard>

          <StyledCard sx={{ minWidth: 275 }}>
            <CardContent>
              <Typography variant="h6">Server Address</Typography>
              <Typography paragraph={true}>
                The address the Ducks server is running on.
              </Typography>
              <TextField
                id="ducks-server-address"
                data-testid="ducks-server-address"
                label="Addresss"
                variant="outlined"
                fullWidth={true}
                onChange={(e) => this.props.onSetEndpoint(e.target.value)}
                value={this.props.settings.ducks.endpoints.audio}
              />
            </CardContent>
          </StyledCard>

          <Card>
            <CardHeader
              title="Logs"
              action={
                <ButtonGroup
                  variant="outlined"
                  aria-label="outlined primary button group"
                >
                  <ButtonGroupIconButton
                    onClick={this.start}
                    color="success"
                    disabled={this.props.ducks.isStarted}
                    data-testid="start-ducks-button"
                  >
                    <PlayArrowIcon />
                  </ButtonGroupIconButton>
                  <ButtonGroupIconButton
                    onClick={this.stop}
                    color="error"
                    data-testid="stop-ducks-button"
                    disabled={!this.props.ducks.isStarted}
                  >
                    <StopIcon />
                  </ButtonGroupIconButton>
                  <ButtonGroupIconButton
                    onClick={this.restart}
                    color="warning"
                    data-testid="restart-ducks-button"
                    disabled={!this.props.ducks.isStarted}
                  >
                    <ReplayIcon />
                  </ButtonGroupIconButton>
                  <ButtonGroupIconButton
                    onClick={this.props.onClearDucksLogs}
                    data-testid="clear-ducks-log-button"
                  >
                    <DeleteIcon />
                  </ButtonGroupIconButton>
                </ButtonGroup>
              }
            />
            <CardContent>{this.generateLogBody()}</CardContent>
          </Card>
        </Container>
      </Scrollbars>
    );
  }
}
