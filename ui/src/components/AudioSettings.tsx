import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SpeedIcon from "@mui/icons-material/Speed";
import SyncIcon from "@mui/icons-material/Sync";
import TuneIcon from "@mui/icons-material/Tune";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Switch,
  Typography,
  type SelectChangeEvent,
} from "@mui/material";
import { useState } from "react";
import type { AudioDevice } from "../types/models";

export interface AudioDeviceSelection {
  type: string;
  inputName?: string;
  outputName?: string;
  sampleRate?: number;
  bufferSize?: number;
}

export interface MixerManagedAudioInfo {
  enabled: boolean;
  primaryInputDevice?: string;
  primaryOutputDevice?: string;
  onOpenMixer?: () => void;
}

export interface AudioSettingsProps {
  onListDevices: () => void;
  audioDevices: AudioDevice[];
  currentAudioDevice: AudioDevice;
  onSetAudioDevice: (selection: AudioDeviceSelection) => void;
  isEngineRunning?: boolean;
  isLoadingDevices?: boolean;
  deviceError?: string | null;
  onStartEngine?: () => void;
  onOpenSetupWizard?: () => void;
  mixerManaged?: MixerManagedAudioInfo;
}

const selectSx = {
  bgcolor: "#102544",
  color: "#f8fafc",
  borderRadius: "8px",
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.2)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(96, 165, 250, 0.45)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#2979ff",
  },
};

const VOICEMEETER_INSERT_PATTERN = /voicemeeter.*insert.*asio/i;

function formatChannelPreview(channels: string[]): string {
  if (channels.length <= 4) {
    return channels.join(", ");
  }
  return `${channels.slice(0, 4).join(", ")}, +${channels.length - 4} more`;
}

const AudioSettings = ({
  onListDevices,
  audioDevices,
  currentAudioDevice,
  onSetAudioDevice,
  isEngineRunning = true,
  isLoadingDevices = false,
  deviceError = null,
  onStartEngine,
  onOpenSetupWizard,
  mixerManaged,
}: AudioSettingsProps) => {
  const [guideOpen, setGuideOpen] = useState(false);
  const [overrideStandaloneDevice, setOverrideStandaloneDevice] = useState(false);
  const isMixerManaged = Boolean(mixerManaged?.enabled);
  const standaloneLocked = isMixerManaged && !overrideStandaloneDevice;

  const audioTypes = Array.from(new Set(audioDevices.map((d) => d.type)));
  const isAsio = currentAudioDevice.type.toUpperCase().includes("ASIO");

  const inputDevices = audioDevices.filter(
    (device) => device.type === currentAudioDevice.type && device.io === "INPUT"
  );
  const outputDevices = audioDevices.filter(
    (device) => device.type === currentAudioDevice.type && device.io === "OUTPUT"
  );
  const asioDevices = inputDevices.length > 0 ? inputDevices : outputDevices;

  const activeInputName =
    currentAudioDevice.inputDeviceName || currentAudioDevice.name || "";
  const activeOutputName =
    currentAudioDevice.outputDeviceName || currentAudioDevice.name || "";

  const voicemeeterInsertDevice = audioDevices.find((device) =>
    VOICEMEETER_INSERT_PATTERN.test(device.name)
  );
  const isVoicemeeterSelected = Boolean(
    voicemeeterInsertDevice &&
      currentAudioDevice.type === voicemeeterInsertDevice.type &&
      activeInputName === voicemeeterInsertDevice.name
  );

  const handleAudioTypeSelected = (e: SelectChangeEvent<string>) => {
    onSetAudioDevice({
      type: e.target.value,
      inputName: "",
      outputName: "",
    });
  };

  const handleAsioDeviceSelected = (e: SelectChangeEvent<string>) => {
    const selectedName = e.target.value;
    onSetAudioDevice({
      type: currentAudioDevice.type,
      inputName: selectedName,
      outputName: selectedName,
    });
  };

  const handleInputDeviceSelected = (e: SelectChangeEvent<string>) => {
    const selectedInput = e.target.value;
    const fallbackOutput = outputDevices.some((d) => d.name === activeOutputName)
      ? activeOutputName
      : outputDevices[0]?.name ?? "";
    onSetAudioDevice({
      type: currentAudioDevice.type,
      inputName: selectedInput,
      outputName: fallbackOutput,
    });
  };

  const handleOutputDeviceSelected = (e: SelectChangeEvent<string>) => {
    const selectedOutput = e.target.value;
    const fallbackInput = inputDevices.some((d) => d.name === activeInputName)
      ? activeInputName
      : inputDevices[0]?.name ?? "";
    onSetAudioDevice({
      type: currentAudioDevice.type,
      inputName: fallbackInput,
      outputName: selectedOutput,
    });
  };

  const handleUseVoicemeeterInsert = () => {
    if (!voicemeeterInsertDevice) {
      return;
    }
    onSetAudioDevice({
      type: voicemeeterInsertDevice.type,
      inputName: voicemeeterInsertDevice.name,
      outputName: voicemeeterInsertDevice.name,
    });
  };

  const sampleRateOptions = Array.from(
    new Set([
      ...(currentAudioDevice.sampleRates && currentAudioDevice.sampleRates.length > 0
        ? currentAudioDevice.sampleRates
        : [44100, 48000, 96000]),
      ...(currentAudioDevice.sampleRate > 0 ? [currentAudioDevice.sampleRate] : []),
    ])
  ).sort((a, b) => a - b);

  const bufferSizeOptions = Array.from(
    new Set([
      ...(currentAudioDevice.bufferSizes && currentAudioDevice.bufferSizes.length > 0
        ? currentAudioDevice.bufferSizes
        : [64, 128, 256, 512, 1024]),
      ...(currentAudioDevice.bufferSize > 0 ? [currentAudioDevice.bufferSize] : []),
    ])
  ).sort((a, b) => a - b);

  const handleSampleRateSelected = (e: SelectChangeEvent<number>) => {
    const nextRate = Number(e.target.value);
    if (!Number.isFinite(nextRate) || nextRate <= 0) return;
    onSetAudioDevice({
      type: currentAudioDevice.type || (isMixerManaged ? "ASIO" : "Windows Audio"),
      inputName: activeInputName,
      outputName: activeOutputName,
      sampleRate: nextRate,
      bufferSize: currentAudioDevice.bufferSize || undefined,
    });
  };

  const handleBufferSizeSelected = (e: SelectChangeEvent<number>) => {
    const nextSize = Number(e.target.value);
    if (!Number.isFinite(nextSize) || nextSize <= 0) return;
    onSetAudioDevice({
      type: currentAudioDevice.type || (isMixerManaged ? "ASIO" : "Windows Audio"),
      inputName: activeInputName,
      outputName: activeOutputName,
      sampleRate: currentAudioDevice.sampleRate || undefined,
      bufferSize: nextSize,
    });
  };

  const inputChannels = currentAudioDevice.inputChannelNames ?? [];
  const outputChannels = currentAudioDevice.outputChannelNames ?? [];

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
          bgcolor: "#1d3f73",
          border: "1px solid rgba(147, 197, 253, 0.18)",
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
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.25, alignItems: "center" }}>
          {onOpenSetupWizard && (
            <Button
              variant="outlined"
              startIcon={<AutoAwesomeIcon sx={{ fontSize: 16 }} />}
              onClick={onOpenSetupWizard}
              data-testid="open-setup-wizard-button"
              sx={{
                borderColor: "rgba(255, 212, 59, 0.42)",
                color: "#ffd43b",
                fontWeight: 700,
                textTransform: "none",
                borderRadius: "8px",
                "&:hover": {
                  borderColor: "#ffd43b",
                  bgcolor: "rgba(255, 212, 59, 0.1)",
                },
              }}
            >
              Setup Wizard
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={
              isLoadingDevices ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <SyncIcon />
              )
            }
            onClick={onListDevices}
            disabled={isLoadingDevices || !isEngineRunning}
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
            {isLoadingDevices ? "Scanning..." : "Refresh Devices"}
          </Button>
        </Box>
      </Paper>

      {!isEngineRunning && (
        <Alert
          severity="info"
          action={
            onStartEngine ? (
              <Button
                color="inherit"
                size="small"
                startIcon={<PlayArrowIcon />}
                onClick={onStartEngine}
                sx={{ textTransform: "none", fontWeight: 700 }}
              >
                Start Engine
              </Button>
            ) : undefined
          }
          sx={{
            borderRadius: "10px",
            bgcolor: "rgba(41, 121, 255, 0.14)",
            color: "#e2e8f0",
            border: "1px solid rgba(96, 165, 250, 0.3)",
          }}
        >
          Start the audio engine to enumerate and configure audio hardware devices.
        </Alert>
      )}

      {deviceError && (
        <Alert
          severity="error"
          sx={{
            borderRadius: "10px",
            bgcolor: "rgba(239, 68, 68, 0.14)",
            color: "#fecaca",
            border: "1px solid rgba(248, 113, 113, 0.3)",
          }}
        >
          {deviceError}
        </Alert>
      )}

      {isMixerManaged && (
        <Paper
          elevation={0}
          data-testid="mixer-managed-banner"
          sx={{
            p: 2.25,
            borderRadius: "12px",
            bgcolor: "#102544",
            border: "1px solid rgba(34, 197, 94, 0.38)",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            backgroundImage: "none",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.4 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Chip
                  size="small"
                  label="MANAGED BY STUDIO MIXER"
                  sx={{
                    height: 20,
                    fontSize: "0.66rem",
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                    bgcolor: "rgba(34, 197, 94, 0.14)",
                    color: "#4ade80",
                    border: "1px solid rgba(34, 197, 94, 0.35)",
                  }}
                />
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#f8fafc" }}>
                  Ducks Studio Mixer owns your ASIO / Audio Hardware
                </Typography>
              </Box>
              <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
                {mixerManaged?.primaryInputDevice || mixerManaged?.primaryOutputDevice
                  ? `Active Mixer Hardware — Input: ${
                      mixerManaged.primaryInputDevice || "None"
                    } • Output: ${mixerManaged.primaryOutputDevice || "None"}`
                  : "Configure your ASIO / WASAPI inputs and outputs directly in Studio Mixer. Patchbay FX chains run inline on each Mixer channel strip."}
              </Typography>
            </Box>
            {mixerManaged?.onOpenMixer && (
              <Button
                size="small"
                variant="contained"
                onClick={mixerManaged.onOpenMixer}
                sx={{
                  bgcolor: "#22c55e",
                  color: "#071122",
                  fontWeight: 800,
                  textTransform: "none",
                  borderRadius: "8px",
                  "&:hover": { bgcolor: "#16a34a" },
                }}
              >
                Open Studio Mixer
              </Button>
            )}
          </Box>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
              px: 1.5,
              py: 1,
              borderRadius: "8px",
              bgcolor: "#071122",
              border: "1px solid rgba(147, 197, 253, 0.16)",
            }}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: "#f1f5f9", fontSize: "0.8rem" }}>
                Override Standalone Patchbay Device (Advanced)
              </Typography>
              <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                Keep OFF for the standard Studio Mixer + inline FX workflow. Turn ON only if you want a separate standalone audio interface when Studio Mixer is disabled.
              </Typography>
            </Box>
            <Switch
              checked={overrideStandaloneDevice}
              data-testid="override-standalone-device-switch"
              inputProps={{ "aria-label": "Override Standalone Patchbay Device" }}
              onChange={(_e, next) => setOverrideStandaloneDevice(next)}
              sx={{
                "& .MuiSwitch-switchBase.Mui-checked": { color: "#ffd43b" },
                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                  backgroundColor: "#f59e0b",
                },
              }}
            />
          </Box>
        </Paper>
      )}

      {/* Driver & Device Selection Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: "12px",
          bgcolor: "#1d3f73",
          border: "1px solid rgba(147, 197, 253, 0.18)",
          display: "flex",
          flexDirection: "column",
          gap: 2.25,
          backgroundImage: "none",
          opacity: standaloneLocked ? 0.55 : 1,
          transition: "opacity 150ms ease",
        }}
      >
        {standaloneLocked && (
          <Typography variant="caption" sx={{ color: "#ffd43b", fontWeight: 700 }}>
            Standalone device selection is locked while Studio Mixer manages your hardware (using Ducks Mixer routing). Toggle Override above to customize.
          </Typography>
        )}
        <FormControl fullWidth size="small" disabled={standaloneLocked}>
          <InputLabel id="audio-engine" sx={{ color: "#94a3b8" }}>
            Driver / Engine
          </InputLabel>
          <Select
            labelId="audio-engine"
            id="audio-engine-select"
            value={currentAudioDevice.type}
            label="Driver / Engine"
            disabled={standaloneLocked}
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

        {isAsio ? (
          <FormControl fullWidth size="small" disabled={standaloneLocked}>
            <InputLabel id="audio-devices" sx={{ color: "#94a3b8" }}>
              ASIO Device (Input &amp; Output)
            </InputLabel>
            <Select
              labelId="audio-devices"
              id="audio-devices-select"
              value={activeInputName}
              label="ASIO Device (Input & Output)"
              disabled={standaloneLocked}
              onChange={handleAsioDeviceSelected}
              data-testid="audio-device-select"
              sx={selectSx}
            >
              {asioDevices.map((device) => (
                <MenuItem key={device.name} value={device.name}>
                  <Typography variant="body2">{device.name}</Typography>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        ) : (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              gap: 2,
            }}
          >
            <FormControl fullWidth size="small" disabled={standaloneLocked}>
              <InputLabel id="audio-devices" sx={{ color: "#94a3b8" }}>
                Input Device
              </InputLabel>
              <Select
                labelId="audio-devices"
                id="audio-devices-select"
                value={
                  inputDevices.some((d) => d.name === activeInputName)
                    ? activeInputName
                    : ""
                }
                label="Input Device"
                disabled={standaloneLocked}
                onChange={handleInputDeviceSelected}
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

            <FormControl fullWidth size="small" disabled={standaloneLocked}>
              <InputLabel id="audio-output-devices" sx={{ color: "#94a3b8" }}>
                Output Device
              </InputLabel>
              <Select
                labelId="audio-output-devices"
                id="audio-output-devices-select"
                value={
                  outputDevices.some((d) => d.name === activeOutputName)
                    ? activeOutputName
                    : ""
                }
                label="Output Device"
                disabled={standaloneLocked}
                onChange={handleOutputDeviceSelected}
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
        )}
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
            bgcolor: "#071122",
            border: "1px solid rgba(96, 165, 250, 0.3)",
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
          <FormControl fullWidth size="small" disabled={!isEngineRunning}>
            <Select
              value={currentAudioDevice.sampleRate || 48000}
              onChange={handleSampleRateSelected}
              data-testid="current-device-sampleRate"
              inputProps={{ "aria-label": "Sample Rate (Hz)" }}
              sx={{
                bgcolor: "#0c1a33",
                color: "#ffd43b",
                borderRadius: "8px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "1.35rem",
                fontWeight: 800,
                "& .MuiOutlinedInput-notchedOutline": {
                  borderColor: "rgba(96, 165, 250, 0.28)",
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#60a5fa",
                },
                "& .MuiSvgIcon-root": { color: "#ffd43b" },
              }}
            >
              {sampleRateOptions.map((rate) => (
                <MenuItem key={rate} value={rate} sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                  {rate.toLocaleString()} Hz
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography variant="caption" sx={{ color: "#64748b", display: "block", mt: 0.75 }}>
            Match your ASIO / interface clock rate (48,000 Hz recommended for RNNoise &amp; Studio Mixer)
          </Typography>
        </Paper>

        <Paper
          elevation={0}
          sx={{
            p: 2.5,
            borderRadius: "12px",
            bgcolor: "#071122",
            border: "1px solid rgba(255, 212, 59, 0.3)",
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
          <FormControl fullWidth size="small" disabled={!isEngineRunning}>
            <Select
              value={currentAudioDevice.bufferSize || 256}
              onChange={handleBufferSizeSelected}
              data-testid="current-device-buffersize"
              inputProps={{ "aria-label": "Buffer Size (Samples)" }}
              sx={{
                bgcolor: "#0c1a33",
                color: "#60a5fa",
                borderRadius: "8px",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "1.35rem",
                fontWeight: 800,
                "& .MuiOutlinedInput-notchedOutline": {
                  borderColor: "rgba(255, 212, 59, 0.28)",
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#ffd43b",
                },
                "& .MuiSvgIcon-root": { color: "#60a5fa" },
              }}
            >
              {bufferSizeOptions.map((size) => (
                <MenuItem key={size} value={size} sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                  {size} samples
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography variant="caption" sx={{ color: "#64748b", display: "block", mt: 0.75 }}>
            Lower buffers reduce latency at higher CPU cost (ASIO panel may override hardware buffer)
          </Typography>
        </Paper>
      </Box>

      {(inputChannels.length > 0 || outputChannels.length > 0) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {inputChannels.length > 0 && (
            <Chip
              size="small"
              label={`Inputs: ${inputChannels.length} ch (${formatChannelPreview(inputChannels)})`}
              sx={{
                bgcolor: "rgba(15, 23, 42, 0.7)",
                color: "#cbd5e1",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.72rem",
              }}
            />
          )}
          {outputChannels.length > 0 && (
            <Chip
              size="small"
              label={`Outputs: ${outputChannels.length} ch (${formatChannelPreview(outputChannels)})`}
              sx={{
                bgcolor: "rgba(15, 23, 42, 0.7)",
                color: "#cbd5e1",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.72rem",
              }}
            />
          )}
        </Box>
      )}

      {/* Voicemeeter Insert Quick-Setup Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          borderRadius: "12px",
          bgcolor: "#1d3f73",
          border: "1px solid rgba(255, 212, 59, 0.24)",
          backgroundImage: "none",
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1.5,
          }}
        >
          <Box
            onClick={() => setGuideOpen((prev) => !prev)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              cursor: "pointer",
              userSelect: "none",
              flexGrow: 1,
            }}
          >
            <TuneIcon sx={{ fontSize: 18, color: "#ffd43b" }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "#f1f5f9" }}>
              Voicemeeter Insert Setup Guide
            </Typography>
            {guideOpen ? (
              <ExpandLessIcon sx={{ fontSize: 18, color: "#94a3b8" }} />
            ) : (
              <ExpandMoreIcon sx={{ fontSize: 18, color: "#94a3b8" }} />
            )}
          </Box>

          {voicemeeterInsertDevice && !isVoicemeeterSelected && (
            <Button
              size="small"
              variant="contained"
              onClick={handleUseVoicemeeterInsert}
              sx={{
                bgcolor: "#ffd43b",
                color: "#071122",
                fontWeight: 800,
                textTransform: "none",
                borderRadius: "8px",
                "&:hover": { bgcolor: "#ffea70" },
              }}
            >
              Use Voicemeeter Insert
            </Button>
          )}
        </Box>

        <Collapse in={guideOpen}>
          <Box
            component="ol"
            sx={{
              m: 0,
              mt: 1.5,
              pl: 2.5,
              display: "flex",
              flexDirection: "column",
              gap: 0.75,
              color: "#cbd5e1",
              fontSize: "0.84rem",
            }}
          >
            <li>
              Open Voicemeeter and go to <strong>Menu &rarr; System Settings / Options</strong>.
            </li>
            <li>
              Under <strong>PATCH INSERT (PRE-FX)</strong> at the bottom, enable{" "}
              <strong>in1 Left</strong> and <strong>in1 Right</strong> (blue).
            </li>
            <li>
              Select <strong>Driver: ASIO</strong> and{" "}
              <strong>Device: Voicemeeter ... Insert Virtual ASIO</strong> here in Ducks.
            </li>
            <li>
              Keep Voicemeeter&apos;s built-in <strong>Denoiser at 0</strong> on Strip 1 for
              full stereo L/R routing (it only processes the Left channel).
            </li>
          </Box>
        </Collapse>
      </Paper>
    </Box>
  );
};

export default AudioSettings;
