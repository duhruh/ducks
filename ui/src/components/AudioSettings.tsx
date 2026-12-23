import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import SpeedIcon from "@mui/icons-material/Speed";
import SyncIcon from "@mui/icons-material/Sync";
import {
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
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

const selectSx = {
  bgcolor: "#0c1322",
  color: "#f1f5f9",
  borderRadius: "8px",
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(148, 163, 184, 0.16)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(96, 165, 250, 0.45)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#2979ff",
  },
};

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

  const inputDevices = audioDevices.filter(
    (device) => device.type === currentAudioDevice.type && device.io === "INPUT"
  );
  const outputDevices = audioDevices.filter(
    (device) => device.type === currentAudioDevice.type && device.io === "OUTPUT"
  );

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2.25,
        height: "100%",
        overflowY: "auto",
        pr: 0.5,
        pb: 4,
      }}
    >
      {/* Header Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: "12px",
          bgcolor: "#18233a",
          border: "1px solid rgba(148, 163, 184, 0.14)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          backgroundImage: "none",
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#f1f5f9" }}>
            Audio Hardware
          </Typography>
          <Typography variant="caption" sx={{ color: "#94a3b8" }}>
            Select your audio driver and interface devices for low-latency routing.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<SyncIcon />}
          onClick={onListDevices}
          data-testid="list-devices-button"
          sx={{
            bgcolor: "#2979ff",
            color: "#f8fafc",
            fontWeight: 700,
            textTransform: "none",
            borderRadius: "8px",
            "&:hover": { bgcolor: "#1d4ed8" },
          }}
        >
          Refresh Devices
        </Button>
      </Paper>

      {/* Driver & Device Selection Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: "12px",
          bgcolor: "#18233a",
          border: "1px solid rgba(148, 163, 184, 0.14)",
          display: "flex",
          flexDirection: "column",
          gap: 2.25,
          backgroundImage: "none",
        }}
      >
        <FormControl fullWidth size="small">
          <InputLabel id="audio-engine" sx={{ color: "#94a3b8" }}>
            Driver / Engine
          </InputLabel>
          <Select
            labelId="audio-engine"
            id="audio-engine-select"
            value={currentAudioDevice.type}
            label="Driver / Engine"
            onChange={handleAudioTypeSelected}
            data-testid="audio-engine-select"
            sx={selectSx}
          >
            {audioTypes.map((type) => (
              <MenuItem key={type} value={type}>
                <Typography variant="body2">{type}</Typography>
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: 2,
          }}
        >
          <FormControl fullWidth size="small">
            <InputLabel id="audio-devices" sx={{ color: "#94a3b8" }}>
              Input Device
            </InputLabel>
            <Select
              labelId="audio-devices"
              id="audio-devices-select"
              value={currentAudioDevice.name}
              label="Input Device"
              onChange={handleDeviceSelected}
              data-testid="audio-device-select"
              sx={selectSx}
            >
              {inputDevices.map((device) => (
                <MenuItem key={device.name} value={device.name}>
                  <Typography variant="body2">{device.name}</Typography>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth size="small">
            <InputLabel id="audio-output-devices" sx={{ color: "#94a3b8" }}>
              Output Device
            </InputLabel>
            <Select
              labelId="audio-output-devices"
              id="audio-output-devices-select"
              value={
                outputDevices.some((d) => d.name === currentAudioDevice.name)
                  ? currentAudioDevice.name
                  : outputDevices[0]?.name ?? ""
              }
              label="Output Device"
              onChange={handleDeviceSelected}
              sx={selectSx}
            >
              {outputDevices.map((device) => (
                <MenuItem key={device.name} value={device.name}>
                  <Typography variant="body2">{device.name}</Typography>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
      </Paper>

      {/* Hardware Spec Cards */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 2,
        }}
      >
        <Paper
          elevation={0}
          sx={{
            p: 2.5,
            borderRadius: "12px",
            bgcolor: "#070b12",
            border: "1px solid rgba(96, 165, 250, 0.25)",
            backgroundImage: "none",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.25 }}>
            <GraphicEqIcon sx={{ fontSize: 18, color: "#60a5fa" }} />
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#94a3b8",
              }}
            >
              SAMPLE RATE (HZ)
            </Typography>
          </Box>
          <TextField
            value={currentAudioDevice.sampleRate}
            data-testid="current-device-sampleRate"
            disabled
            fullWidth
            variant="standard"
            InputProps={{ disableUnderline: true }}
            sx={{
              "& .MuiInputBase-input.Mui-disabled": {
                WebkitTextFillColor: "#ffd43b",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "1.75rem",
                fontWeight: 800,
                padding: 0,
              },
            }}
          />
          <Typography variant="caption" sx={{ color: "#475569" }}>
            Clock rate reported by active interface
          </Typography>
        </Paper>

        <Paper
          elevation={0}
          sx={{
            p: 2.5,
            borderRadius: "12px",
            bgcolor: "#070b12",
            border: "1px solid rgba(255, 212, 59, 0.25)",
            backgroundImage: "none",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.25 }}>
            <SpeedIcon sx={{ fontSize: 18, color: "#ffd43b" }} />
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#94a3b8",
              }}
            >
              BUFFER SIZE (SAMPLES)
            </Typography>
          </Box>
          <TextField
            value={currentAudioDevice.bufferSize}
            data-testid="current-device-buffersize"
            disabled
            fullWidth
            variant="standard"
            InputProps={{ disableUnderline: true }}
            sx={{
              "& .MuiInputBase-input.Mui-disabled": {
                WebkitTextFillColor: "#60a5fa",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "1.75rem",
                fontWeight: 800,
                padding: 0,
              },
            }}
          />
          <Typography variant="caption" sx={{ color: "#475569" }}>
            Lower buffers reduce latency at higher CPU cost
          </Typography>
        </Paper>
      </Box>
    </Box>
  );
};

export default AudioSettings;
