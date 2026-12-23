import DeleteIcon from "@mui/icons-material/Delete";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import ReplayIcon from "@mui/icons-material/Replay";
import StopIcon from "@mui/icons-material/Stop";
import {
  Box,
  Button,
  ButtonGroup,
  Card,
  CardContent,
  CardHeader,
  Container,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import type { DucksState } from "../reducers/ducks";
import type { SettingsState } from "../reducers/settings";
import ButtonGroupIconButton from "./ButtonGroupIconButton";

const StyledCard = styled(Card)({
  border: 0,
  boxShadow: "none",
});

export interface DuckSettingsProps {
  settings: SettingsState;
  ducks: DucksState;
  onClearDucksLogs: () => void;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  updateProcessConfig: (exe: string, configPath: string) => void;
  initializeClient: (endpoint: string) => void;
  onSetExe: (exe: string) => void;
  onSetConfigPath: (configPath: string) => void;
  onSetAudioEndpoint: (endpoint: string) => void;
  onSetAuthEndpoint: (endpoint: string) => void;
  onSetGraphEndpoint: (endpoint: string) => void;
}

const DuckSettings = ({
  settings,
  ducks,
  onClearDucksLogs,
  onStart,
  onStop,
  onRestart,
  updateProcessConfig,
  initializeClient,
  onSetExe,
  onSetConfigPath,
  onSetAudioEndpoint,
  onSetAuthEndpoint,
  onSetGraphEndpoint,
}: DuckSettingsProps) => {
  const handleStart = () => {
    updateProcessConfig(settings.ducks.exe, settings.ducks.configPath);
    onStart();
  };

  const handleSave = () => {
    updateProcessConfig(settings.ducks.exe, settings.ducks.configPath);
    if (ducks.isRunning) {
      initializeClient(settings.ducks.endpoints.audio);
    }
  };

  return (
    <Box sx={{ overflowY: "auto", flexGrow: 1, height: "100%" }}>
      <Container maxWidth="md" sx={{ paddingBottom: "40px" }}>
        <Button
          variant="outlined"
          color="primary"
          onClick={handleSave}
          data-testid="save-ducks-config-button"
          sx={{ mb: 2 }}
        >
          Save
        </Button>

        <StyledCard sx={{ minWidth: 275 }}>
          <CardContent>
            <Typography variant="h6">Server</Typography>
            <Typography sx={{ mb: 1 }}>
              Path to the Ducks audio engine executable.
            </Typography>
            <TextField
              id="ducks-exe-path"
              label="Ducks path"
              placeholder="Path to Ducks executable"
              data-testid="ducks-exe-path"
              variant="outlined"
              fullWidth
              onChange={(e) => onSetExe(e.target.value)}
              value={settings.ducks.exe}
            />
          </CardContent>
        </StyledCard>

        <StyledCard sx={{ minWidth: 275 }}>
          <CardContent>
            <Typography variant="h6">Config</Typography>
            <Typography sx={{ mb: 1 }}>
              Path to the Ducks TOML configuration file.
            </Typography>
            <TextField
              id="ducks-exe-config-path"
              data-testid="ducks-exe-config-path"
              label="Config path"
              variant="outlined"
              fullWidth
              onChange={(e) => onSetConfigPath(e.target.value)}
              value={settings.ducks.configPath}
            />
          </CardContent>
        </StyledCard>

        <StyledCard sx={{ minWidth: 275 }}>
          <CardContent>
            <Typography variant="h6">Audio Engine Address</Typography>
            <Typography sx={{ mb: 1 }}>
              gRPC address the Ducks audio engine listens on.
            </Typography>
            <TextField
              id="ducks-server-address"
              data-testid="ducks-server-address"
              label="Audio Endpoint"
              variant="outlined"
              fullWidth
              onChange={(e) => onSetAudioEndpoint(e.target.value)}
              value={settings.ducks.endpoints.audio}
            />
          </CardContent>
        </StyledCard>

        <StyledCard sx={{ minWidth: 275 }}>
          <CardContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography variant="h6">Backend API Endpoints</Typography>
            <TextField
              id="auth-server-address"
              label="Auth Service URL"
              variant="outlined"
              fullWidth
              onChange={(e) => onSetAuthEndpoint(e.target.value)}
              value={settings.ducks.endpoints.auth}
            />
            <TextField
              id="graph-server-address"
              label="Graph Service URL"
              variant="outlined"
              fullWidth
              onChange={(e) => onSetGraphEndpoint(e.target.value)}
              value={settings.ducks.endpoints.graph}
            />
          </CardContent>
        </StyledCard>

        <Card>
          <CardHeader
            title="Logs"
            action={
              <ButtonGroup variant="outlined" aria-label="Engine controls">
                <ButtonGroupIconButton
                  onClick={handleStart}
                  color="success"
                  disabled={ducks.isStarted}
                  data-testid="start-ducks-button"
                  title="Start"
                >
                  <PlayArrowIcon />
                </ButtonGroupIconButton>
                <ButtonGroupIconButton
                  onClick={onStop}
                  color="error"
                  data-testid="stop-ducks-button"
                  disabled={!ducks.isStarted}
                  title="Stop"
                >
                  <StopIcon />
                </ButtonGroupIconButton>
                <ButtonGroupIconButton
                  onClick={onRestart}
                  color="warning"
                  data-testid="restart-ducks-button"
                  disabled={!ducks.isStarted}
                  title="Restart"
                >
                  <ReplayIcon />
                </ButtonGroupIconButton>
                <ButtonGroupIconButton
                  onClick={onClearDucksLogs}
                  data-testid="clear-ducks-log-button"
                  title="Clear logs"
                >
                  <DeleteIcon />
                </ButtonGroupIconButton>
              </ButtonGroup>
            }
          />
          <CardContent>
            {!ducks.isStarted && settings.ducks.logs.length === 0 ? (
              <Typography>Server not running...</Typography>
            ) : (
              <TableContainer sx={{ maxHeight: 400, overflowY: "auto" }}>
                <Table size="small" aria-label="Ducks engine logs">
                  <TableBody>
                    {settings.ducks.logs.map((line, i) => (
                      <TableRow key={i}>
                        <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                          {line}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
};

export default DuckSettings;
