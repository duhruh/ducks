import {
  Button,
  Container,
  FormControl,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  TextField,
  Typography,
  type SelectChangeEvent,
} from "@mui/material";
import type { AudioDevice } from "../types/models";

export interface AudioSettingsProps {
  onListDevices: () => void;
  audioDevices: AudioDevice[];
  currentAudioDevice: AudioDevice;
  onSetAudioDevice: (device: AudioDevice) => void;
}

const AudioSettings = ({
  onListDevices,
  audioDevices,
  currentAudioDevice,
  onSetAudioDevice,
}: AudioSettingsProps) => {
  const audioTypes = Array.from(new Set(audioDevices.map((d) => d.type)));

  const handleAudioTypeSelected = (e: SelectChangeEvent<string>) => {
    onSetAudioDevice({
      type: e.target.value,
      name: "",
      bufferSize: 0,
      sampleRate: 0,
    });
  };

  const handleDeviceSelected = (e: SelectChangeEvent<string>) => {
    const match = audioDevices.find(
      (device) =>
        device.type === currentAudioDevice.type &&
        device.name === e.target.value
    );
    if (match) {
      onSetAudioDevice(match);
    }
  };

  const matchingDevices = audioDevices.filter(
    (device) => device.type === currentAudioDevice.type && device.io === "INPUT"
  );

  return (
    <Container maxWidth="md">
      <Button onClick={onListDevices} data-testid="list-devices-button">
        List Devices
      </Button>
      <List>
        <ListItem>
          <ListItemText primary="Audio Engine" />
          <FormControl sx={{ minWidth: 300 }}>
            <InputLabel id="audio-engine">Engine</InputLabel>
            <Select
              labelId="audio-engine"
              id="audio-engine-select"
              value={currentAudioDevice.type}
              label="Engine"
              autoWidth
              onChange={handleAudioTypeSelected}
              data-testid="audio-engine-select"
            >
              {audioTypes.map((type) => (
                <MenuItem key={type} value={type}>
                  <Typography>{type}</Typography>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </ListItem>
        <ListItem>
          <ListItemText primary="Devices" />
          <FormControl sx={{ minWidth: 300 }}>
            <InputLabel id="audio-devices">Device</InputLabel>
            <Select
              labelId="audio-devices"
              id="audio-devices-select"
              value={currentAudioDevice.name}
              label="Device"
              autoWidth
              onChange={handleDeviceSelected}
              data-testid="audio-device-select"
            >
              {matchingDevices.map((device) => (
                <MenuItem key={device.name} value={device.name}>
                  <Typography>{device.name}</Typography>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </ListItem>
        <ListItem>
          <ListItemText primary="Buffer Size" />
          <TextField
            value={currentAudioDevice.bufferSize}
            data-testid="current-device-buffersize"
            disabled
          />
        </ListItem>
        <ListItem>
          <ListItemText primary="Sample Rate" />
          <TextField
            value={currentAudioDevice.sampleRate}
            data-testid="current-device-sampleRate"
            disabled
          />
        </ListItem>
      </List>
    </Container>
  );
};

export default AudioSettings;
