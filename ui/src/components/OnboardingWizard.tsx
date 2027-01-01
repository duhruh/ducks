import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CableRoundedIcon from "@mui/icons-material/CableRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import GraphicEqRoundedIcon from "@mui/icons-material/GraphicEqRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import RocketLaunchRoundedIcon from "@mui/icons-material/RocketLaunchRounded";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Step,
  StepLabel,
  Stepper,
  Switch,
  Typography,
  type SelectChangeEvent,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useCallback, useEffect, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { STARTER_PRESETS, type StarterPreset } from "../data/starterPresets";
import {
  createAndEnable,
  setCurrentlyRunningGraph,
  upsertSavedGraph,
} from "../reducers/dashboard";
import { setAudioDevice, setAudioDevices } from "../reducers/ducks";
import { setMixerEnabled, updateMixerBus } from "../reducers/mixer";
import { setAutoStartEngine, setOnboardingCompleted } from "../reducers/settings";
import { services } from "../store";
import {
  selectDucks,
  selectMixer,
  selectSettings,
  useAppDispatch,
} from "../store/hooks";
import {
  detectVbCableDevices,
  VB_CABLE_DOWNLOAD_URL,
} from "../data/virtualAudio";
import { DECK_COLORS } from "../theme";
import MicCheckCard from "./MicCheckCard";

const VOICEMEETER_INSERT_PATTERN = /voicemeeter.*insert.*asio/i;

const STEPS = ["Audio Hardware", "Voice Sound", "Go Live"];

const selectSx = {
  bgcolor: "#102544",
  color: "#f8fafc",
  borderRadius: "8px",
  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(147, 197, 253, 0.22)",
  },
  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "rgba(96, 165, 250, 0.5)",
  },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#2979ff",
  },
};

export interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
}

const OnboardingWizard = ({ open, onClose }: OnboardingWizardProps) => {
  const ducks = useSelector(selectDucks, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const dispatch = useAppDispatch();

  const [activeStep, setActiveStep] = useState(0);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    STARTER_PRESETS[0]?.id ?? "broadcast-voice"
  );
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [hasAutoScanned, setHasAutoScanned] = useState(false);

  const selectedPreset: StarterPreset =
    STARTER_PRESETS.find((p) => p.id === selectedPresetId) ?? STARTER_PRESETS[0];

  const currentDevice = ducks.currentAudioDevice;
  const audioDevices = ducks.audioDevices;
  const audioTypes = Array.from(new Set(audioDevices.map((d) => d.type)));
  const isAsio = currentDevice.type.toUpperCase().includes("ASIO");

  const inputDevices = audioDevices.filter(
    (d) => d.type === currentDevice.type && d.io === "INPUT"
  );
  const outputDevices = audioDevices.filter(
    (d) => d.type === currentDevice.type && d.io === "OUTPUT"
  );
  const asioDevices = inputDevices.length > 0 ? inputDevices : outputDevices;

  const activeInputName =
    currentDevice.inputDeviceName || currentDevice.name || "";
  const activeOutputName =
    currentDevice.outputDeviceName || currentDevice.name || "";

  const voicemeeterInsertDevice = audioDevices.find((device) =>
    VOICEMEETER_INSERT_PATTERN.test(device.name)
  );
  const isVoicemeeterSelected = Boolean(
    voicemeeterInsertDevice &&
      currentDevice.type === voicemeeterInsertDevice.type &&
      activeInputName === voicemeeterInsertDevice.name
  );

  const vbCable = detectVbCableDevices(audioDevices);
  const b1Bus = mixer.buses.find((b) => b.id === "B1");
  const isVbCableWiredToB1 = Boolean(
    vbCable.cableInput &&
      mixer.enabled &&
      b1Bus?.deviceName === vbCable.cableInput.name
  );

  const handleAutoWireVbCable = () => {
    if (!vbCable.cableInput) return;
    dispatch(setMixerEnabled(true));
    dispatch(
      updateMixerBus({
        id: "B1",
        patch: {
          deviceType: vbCable.cableInput.type || "Windows Audio",
          deviceName: vbCable.cableInput.name,
        },
      })
    );
  };

  const handleListDevices = useCallback(async () => {
    setIsLoadingDevices(true);
    setDeviceError(null);
    try {
      const response = await services.audio.ListAudioDevices();
      dispatch(setAudioDevices(response.devices ?? []));
      try {
        const currentRes = await services.audio.CurrentAudioDevice();
        if (currentRes.device) {
          dispatch(setAudioDevice(currentRes.device));
        }
      } catch {
        // Ignore when no audio device is active yet.
      }
    } catch (err) {
      setDeviceError(`Failed to list audio devices: ${String(err)}`);
    } finally {
      setIsLoadingDevices(false);
    }
  }, [dispatch]);

  useEffect(() => {
    if (!open) {
      setActiveStep(0);
      setHasAutoScanned(false);
      return;
    }
    if (
      ducks.isRunning &&
      audioDevices.length === 0 &&
      !isLoadingDevices &&
      !hasAutoScanned
    ) {
      setHasAutoScanned(true);
      void handleListDevices();
    }
  }, [
    open,
    ducks.isRunning,
    audioDevices.length,
    isLoadingDevices,
    hasAutoScanned,
    handleListDevices,
  ]);

  const applyDeviceSelection = async (selection: {
    type: string;
    inputName?: string;
    outputName?: string;
  }) => {
    setDeviceError(null);
    const inputName = selection.inputName ?? "";
    const outputName = selection.outputName ?? "";
    if (!selection.type || (!inputName && !outputName)) {
      dispatch(
        setAudioDevice({
          type: selection.type,
          name: "",
          inputDeviceName: "",
          outputDeviceName: "",
          bufferSize: 0,
          sampleRate: 0,
        })
      );
      return;
    }

    dispatch(
      setAudioDevice({
        ...currentDevice,
        type: selection.type,
        name: inputName || outputName,
        inputDeviceName: inputName,
        outputDeviceName: outputName,
      })
    );

    if (!ducks.isRunning) {
      return;
    }

    try {
      await services.audio.SetAudioDevice({
        input: { type: selection.type, name: inputName },
        output: { type: selection.type, name: outputName },
      });
      const response = await services.audio.CurrentAudioDevice();
      if (response.device) {
        dispatch(setAudioDevice(response.device));
      }
    } catch (err) {
      setDeviceError(`Failed to switch audio device: ${String(err)}`);
    }
  };

  const handleStartEngine = () => {
    services.processRunner.setExecConfig(
      settings.ducks.exe,
      settings.ducks.configPath
    );
    services.processRunner.start();
  };

  const handleSelectPreset = (preset: StarterPreset) => {
    setSelectedPresetId(preset.id);
    if (ducks.isRunning) {
      dispatch(upsertSavedGraph(preset.graph));
      void dispatch(createAndEnable(preset.graph));
    }
  };

  const handleSkip = () => {
    dispatch(setOnboardingCompleted(true));
    onClose();
  };

  const handleFinish = () => {
    dispatch(upsertSavedGraph(selectedPreset.graph));
    if (ducks.isRunning) {
      void dispatch(createAndEnable(selectedPreset.graph));
    } else {
      dispatch(setCurrentlyRunningGraph(selectedPreset.graph.id));
      if (window.ducksApi?.process && !window.ducksApi.process.isRunning()) {
        handleStartEngine();
      }
    }
    dispatch(setOnboardingCompleted(true));
    onClose();
  };

  const handleAudioTypeChange = (e: SelectChangeEvent<string>) => {
    void applyDeviceSelection({
      type: e.target.value,
      inputName: "",
      outputName: "",
    });
  };

  const handleAsioDeviceChange = (e: SelectChangeEvent<string>) => {
    const name = e.target.value;
    void applyDeviceSelection({
      type: currentDevice.type,
      inputName: name,
      outputName: name,
    });
  };

  const handleInputDeviceChange = (e: SelectChangeEvent<string>) => {
    const selectedInput = e.target.value;
    const fallbackOutput = outputDevices.some((d) => d.name === activeOutputName)
      ? activeOutputName
      : outputDevices[0]?.name ?? "";
    void applyDeviceSelection({
      type: currentDevice.type,
      inputName: selectedInput,
      outputName: fallbackOutput,
    });
  };

  const handleOutputDeviceChange = (e: SelectChangeEvent<string>) => {
    const selectedOutput = e.target.value;
    const fallbackInput = inputDevices.some((d) => d.name === activeInputName)
      ? activeInputName
      : inputDevices[0]?.name ?? "";
    void applyDeviceSelection({
      type: currentDevice.type,
      inputName: fallbackInput,
      outputName: selectedOutput,
    });
  };

  const handleUseVoicemeeterInsert = () => {
    if (!voicemeeterInsertDevice) return;
    void applyDeviceSelection({
      type: voicemeeterInsertDevice.type,
      inputName: voicemeeterInsertDevice.name,
      outputName: voicemeeterInsertDevice.name,
    });
  };

  const summaryDeviceLabel =
    activeInputName ||
    activeOutputName ||
    "Not selected yet (configure anytime in Settings)";

  return (
    <Dialog
      open={open}
      onClose={handleSkip}
      maxWidth="md"
      fullWidth
      data-testid="onboarding-wizard"
      PaperProps={{
        sx: {
          bgcolor: "#16325b",
          border: "1px solid rgba(147, 197, 253, 0.24)",
          borderRadius: "16px",
          backgroundImage: "none",
          boxShadow: "0 24px 64px rgba(2, 6, 23, 0.72)",
        },
      }}
    >
      <DialogTitle sx={{ pb: 1.5, pt: 2.5, px: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mb: 2 }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: "10px",
              bgcolor: alpha(DECK_COLORS.yellow, 0.14),
              border: `1px solid ${alpha(DECK_COLORS.yellow, 0.35)}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AutoAwesomeRoundedIcon
              sx={{ color: DECK_COLORS.yellow, fontSize: 20 }}
            />
          </Box>
          <Box>
            <Typography
              variant="h6"
              sx={{ color: "#f8fafc", fontWeight: 800, lineHeight: 1.2 }}
            >
              Quick Setup Wizard
            </Typography>
            <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
              Get studio-grade live voice audio in under a minute
            </Typography>
          </Box>
        </Box>

        <Stepper activeStep={activeStep} alternativeLabel>
          {STEPS.map((label) => (
            <Step
              key={label}
              sx={{
                "& .MuiStepLabel-label": {
                  color: "#94a3b8",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  "&.Mui-active": { color: DECK_COLORS.yellowLight, fontWeight: 700 },
                  "&.Mui-completed": { color: DECK_COLORS.ledGreen },
                },
                "& .MuiStepIcon-root": {
                  color: "rgba(148, 163, 184, 0.25)",
                  "&.Mui-active": { color: DECK_COLORS.yellow },
                  "&.Mui-completed": { color: DECK_COLORS.ledGreen },
                },
              }}
            >
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
      </DialogTitle>

      <DialogContent sx={{ px: 3, py: 2, minHeight: 280 }}>
        {activeStep === 0 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.5,
              }}
            >
              <Box>
                <Typography
                  variant="subtitle1"
                  sx={{ color: "#f8fafc", fontWeight: 700 }}
                >
                  Choose Your Audio Hardware
                </Typography>
                <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                  Pick your mic interface or Voicemeeter Insert Virtual ASIO for low-latency routing.
                </Typography>
              </Box>
              <Box sx={{ display: "flex", gap: 1 }}>
                {!ducks.isRunning && (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<PlayArrowRoundedIcon />}
                    onClick={handleStartEngine}
                    sx={{
                      bgcolor: DECK_COLORS.ledGreen,
                      color: "#071122",
                      fontWeight: 800,
                      textTransform: "none",
                      borderRadius: "8px",
                      "&:hover": { bgcolor: "#16a34a" },
                    }}
                  >
                    Start Engine
                  </Button>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={
                    isLoadingDevices ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      <SyncRoundedIcon />
                    )
                  }
                  onClick={() => void handleListDevices()}
                  disabled={isLoadingDevices || !ducks.isRunning}
                  data-testid="wizard-refresh-devices"
                  sx={{
                    borderColor: "rgba(147, 197, 253, 0.3)",
                    color: "#dbeafe",
                    textTransform: "none",
                    fontWeight: 700,
                    borderRadius: "8px",
                  }}
                >
                  {isLoadingDevices ? "Scanning..." : "Refresh Devices"}
                </Button>
              </Box>
            </Box>

            {!ducks.isRunning && (
              <Alert
                severity="info"
                sx={{
                  borderRadius: "10px",
                  bgcolor: "rgba(41, 121, 255, 0.14)",
                  color: "#e2e8f0",
                  border: "1px solid rgba(96, 165, 250, 0.3)",
                }}
              >
                {ducks.isStarted
                  ? "Starting the audio engine... devices will appear automatically in a moment."
                  : "Start the audio engine to scan your microphones and ASIO drivers."}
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

            {voicemeeterInsertDevice && (
              <Paper
                elevation={0}
                sx={{
                  p: 1.75,
                  borderRadius: "12px",
                  bgcolor: isVoicemeeterSelected
                    ? alpha(DECK_COLORS.ledGreen, 0.12)
                    : alpha(DECK_COLORS.yellow, 0.1),
                  border: `1px solid ${
                    isVoicemeeterSelected
                      ? alpha(DECK_COLORS.ledGreen, 0.4)
                      : alpha(DECK_COLORS.yellow, 0.35)
                  }`,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1.5,
                  backgroundImage: "none",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                  <TuneRoundedIcon
                    sx={{
                      color: isVoicemeeterSelected
                        ? DECK_COLORS.ledGreen
                        : DECK_COLORS.yellow,
                      fontSize: 20,
                    }}
                  />
                  <Box>
                    <Typography
                      variant="subtitle2"
                      sx={{ color: "#f8fafc", fontWeight: 700 }}
                    >
                      Voicemeeter Insert Detected
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
                      {voicemeeterInsertDevice.name}
                    </Typography>
                  </Box>
                </Box>
                <Button
                  size="small"
                  variant="contained"
                  data-testid="wizard-use-voicemeeter"
                  disabled={isVoicemeeterSelected}
                  onClick={handleUseVoicemeeterInsert}
                  startIcon={
                    isVoicemeeterSelected ? (
                      <CheckCircleRoundedIcon sx={{ fontSize: 16 }} />
                    ) : undefined
                  }
                  sx={{
                    bgcolor: isVoicemeeterSelected
                      ? DECK_COLORS.ledGreen
                      : DECK_COLORS.yellow,
                    color: "#071122",
                    fontWeight: 800,
                    textTransform: "none",
                    borderRadius: "8px",
                    "&:hover": {
                      bgcolor: isVoicemeeterSelected
                        ? DECK_COLORS.ledGreen
                        : "#ffea70",
                    },
                    "&.Mui-disabled": {
                      bgcolor: alpha(DECK_COLORS.ledGreen, 0.3),
                      color: "#dcfce7",
                    },
                  }}
                >
                  {isVoicemeeterSelected
                    ? "Voicemeeter Selected"
                    : "Use Voicemeeter Insert"}
                </Button>
              </Paper>
            )}

            {ducks.isRunning && (
              <Paper
                elevation={0}
                data-testid="wizard-vbcable-card"
                sx={{
                  p: 1.75,
                  borderRadius: "12px",
                  bgcolor: isVbCableWiredToB1
                    ? alpha(DECK_COLORS.ledGreen, 0.12)
                    : vbCable.installed
                    ? alpha(DECK_COLORS.blue, 0.12)
                    : "rgba(16, 37, 68, 0.65)",
                  border: `1px solid ${
                    isVbCableWiredToB1
                      ? alpha(DECK_COLORS.ledGreen, 0.4)
                      : vbCable.installed
                      ? alpha(DECK_COLORS.blueLight, 0.38)
                      : "rgba(147, 197, 253, 0.18)"
                  }`,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1.5,
                  backgroundImage: "none",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                  <CableRoundedIcon
                    sx={{
                      color: isVbCableWiredToB1
                        ? DECK_COLORS.ledGreen
                        : DECK_COLORS.blueLight,
                      fontSize: 20,
                    }}
                  />
                  <Box>
                    <Typography
                      variant="subtitle2"
                      sx={{ color: "#f8fafc", fontWeight: 700 }}
                    >
                      {vbCable.installed
                        ? "VB-Cable Detected (Microsoft-Signed)"
                        : "Need a Virtual Mic for Discord / OBS?"}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
                      {isVbCableWiredToB1
                        ? "B1 wired to VB-Cable — select CABLE Output as your mic in Discord/OBS."
                        : vbCable.installed
                        ? "One click routes Ducks Bus B1 straight into VB-Cable — no Test Signing needed."
                        : "Install free Microsoft-signed VB-Cable as a zero-friction fallback."}
                    </Typography>
                  </Box>
                </Box>
                {vbCable.installed && vbCable.cableInput ? (
                  <Button
                    size="small"
                    variant="contained"
                    data-testid="wizard-autowire-vbcable"
                    disabled={isVbCableWiredToB1}
                    onClick={handleAutoWireVbCable}
                    startIcon={
                      isVbCableWiredToB1 ? (
                        <CheckCircleRoundedIcon sx={{ fontSize: 16 }} />
                      ) : undefined
                    }
                    sx={{
                      textTransform: "none",
                      fontWeight: 800,
                      borderRadius: "8px",
                    }}
                  >
                    {isVbCableWiredToB1
                      ? "B1 Wired to VB-Cable"
                      : "Auto-Wire to B1 Bus"}
                  </Button>
                ) : (
                  <Button
                    component="a"
                    href={VB_CABLE_DOWNLOAD_URL}
                    target="_blank"
                    rel="noreferrer"
                    size="small"
                    variant="outlined"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 14 }} />}
                    data-testid="wizard-download-vbcable"
                    sx={{
                      textTransform: "none",
                      fontWeight: 700,
                      borderRadius: "8px",
                    }}
                  >
                    Download Free VB-Cable
                  </Button>
                )}
              </Paper>
            )}

            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: "12px",
                bgcolor: "#1d3f73",
                border: "1px solid rgba(147, 197, 253, 0.18)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
                backgroundImage: "none",
              }}
            >
              <FormControl fullWidth size="small">
                <InputLabel id="wizard-audio-driver" sx={{ color: "#94a3b8" }}>
                  Driver / Engine
                </InputLabel>
                <Select
                  labelId="wizard-audio-driver"
                  value={currentDevice.type}
                  label="Driver / Engine"
                  onChange={handleAudioTypeChange}
                  sx={selectSx}
                >
                  {audioTypes.map((type) => (
                    <MenuItem key={type} value={type}>
                      {type}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {isAsio ? (
                <FormControl fullWidth size="small">
                  <InputLabel id="wizard-asio-device" sx={{ color: "#94a3b8" }}>
                    ASIO Device (Input &amp; Output)
                  </InputLabel>
                  <Select
                    labelId="wizard-asio-device"
                    value={activeInputName}
                    label="ASIO Device (Input & Output)"
                    onChange={handleAsioDeviceChange}
                    sx={selectSx}
                  >
                    {asioDevices.map((d) => (
                      <MenuItem key={d.name} value={d.name}>
                        {d.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              ) : (
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                    gap: 1.5,
                  }}
                >
                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-input-device" sx={{ color: "#94a3b8" }}>
                      Input Device
                    </InputLabel>
                    <Select
                      labelId="wizard-input-device"
                      value={
                        inputDevices.some((d) => d.name === activeInputName)
                          ? activeInputName
                          : ""
                      }
                      label="Input Device"
                      onChange={handleInputDeviceChange}
                      sx={selectSx}
                    >
                      {inputDevices.map((d) => (
                        <MenuItem key={d.name} value={d.name}>
                          {d.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-output-device" sx={{ color: "#94a3b8" }}>
                      Output Device
                    </InputLabel>
                    <Select
                      labelId="wizard-output-device"
                      value={
                        outputDevices.some((d) => d.name === activeOutputName)
                          ? activeOutputName
                          : ""
                      }
                      label="Output Device"
                      onChange={handleOutputDeviceChange}
                      sx={selectSx}
                    >
                      {outputDevices.map((d) => (
                        <MenuItem key={d.name} value={d.name}>
                          {d.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
              )}

              {(currentDevice.sampleRate > 0 || currentDevice.bufferSize > 0) && (
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                  <Chip
                    size="small"
                    icon={<GraphicEqRoundedIcon sx={{ fontSize: 15 }} />}
                    label={`${currentDevice.sampleRate} Hz • ${currentDevice.bufferSize} samples`}
                    className="font-mono"
                    sx={{
                      bgcolor: "#071122",
                      color: DECK_COLORS.yellowLight,
                      border: "1px solid rgba(255, 212, 59, 0.28)",
                      fontWeight: 700,
                      fontSize: "0.72rem",
                    }}
                  />
                </Box>
              )}
            </Paper>
          </Box>
        )}

        {activeStep === 1 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box>
              <Typography
                variant="subtitle1"
                sx={{ color: "#f8fafc", fontWeight: 700 }}
              >
                Pick Your Voice Sound
              </Typography>
              <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                {ducks.isRunning
                  ? "Click a preset to audition it live on your microphone. You can tweak every stage later."
                  : "Choose a starting voice preset. Every preset uses native low-latency Ducks DSP."}
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 1.5,
              }}
            >
              {STARTER_PRESETS.map((preset) => {
                const isSelected = preset.id === selectedPresetId;
                return (
                  <Paper
                    key={preset.id}
                    elevation={0}
                    role="button"
                    tabIndex={0}
                    data-testid={`wizard-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectPreset(preset);
                      }
                    }}
                    sx={{
                      p: 2,
                      borderRadius: "12px",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.75,
                      bgcolor: isSelected ? "#244c88" : "#122a4d",
                      border: `2px solid ${
                        isSelected
                          ? preset.accentColor
                          : "rgba(147, 197, 253, 0.16)"
                      }`,
                      transition:
                        "border-color 150ms ease, background-color 150ms ease",
                      backgroundImage: "none",
                      "&:hover": {
                        borderColor: preset.accentColor,
                      },
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        <Box
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            bgcolor: preset.accentColor,
                            boxShadow: isSelected
                              ? `0 0 8px ${preset.accentColor}`
                              : "none",
                          }}
                        />
                        <Typography
                          variant="subtitle2"
                          sx={{ color: "#f8fafc", fontWeight: 800 }}
                        >
                          {preset.name}
                        </Typography>
                      </Box>
                      {isSelected && (
                        <CheckCircleRoundedIcon
                          sx={{ fontSize: 18, color: preset.accentColor }}
                        />
                      )}
                    </Box>
                    <Typography
                      variant="caption"
                      sx={{ color: "#cbd5e1", lineHeight: 1.4 }}
                    >
                      {preset.tagline}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ color: "#94a3b8", fontSize: "0.68rem", mt: "auto" }}
                    >
                      Best for: {preset.recommendedFor}
                    </Typography>
                  </Paper>
                );
              })}
            </Box>

            <MicCheckCard
              compact
              isEngineRunning={ducks.isRunning}
              activeGraphId={selectedPreset.graph.id}
            />
          </Box>
        )}

        {activeStep === 2 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box>
              <Typography
                variant="subtitle1"
                sx={{ color: "#f8fafc", fontWeight: 700 }}
              >
                Ready to Go Live
              </Typography>
              <Typography variant="caption" sx={{ color: "#b6cbe6" }}>
                Review your setup and finish to activate your voice chain.
              </Typography>
            </Box>

            <Paper
              elevation={0}
              sx={{
                p: 2.25,
                borderRadius: "12px",
                bgcolor: "#1d3f73",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 2,
                backgroundImage: "none",
              }}
            >
              <Box>
                <Typography
                  variant="caption"
                  sx={{
                    color: "#94a3b8",
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    display: "block",
                    mb: 0.4,
                  }}
                >
                  AUDIO HARDWARE
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "#f8fafc", fontWeight: 700 }}
                >
                  {summaryDeviceLabel}
                </Typography>
                {currentDevice.sampleRate > 0 && (
                  <Typography
                    variant="caption"
                    className="font-mono"
                    sx={{ color: DECK_COLORS.yellowLight }}
                  >
                    {currentDevice.sampleRate} Hz • {currentDevice.bufferSize} samples
                  </Typography>
                )}
              </Box>
              <Box>
                <Typography
                  variant="caption"
                  sx={{
                    color: "#94a3b8",
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    display: "block",
                    mb: 0.4,
                  }}
                >
                  VOICE PRESET
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "#f8fafc", fontWeight: 700 }}
                >
                  {selectedPreset.name}
                </Typography>
                <Typography variant="caption" sx={{ color: "#cbd5e1" }}>
                  {selectedPreset.graph.nodes.filter((n) => n.type === "Plugin").length}{" "}
                  built-in Ducks DSP stages
                </Typography>
              </Box>
            </Paper>

            <Alert
              severity="info"
              sx={{
                borderRadius: "10px",
                bgcolor: "rgba(41, 121, 255, 0.14)",
                color: "#e2e8f0",
                border: "1px solid rgba(96, 165, 250, 0.3)",
              }}
            >
              <strong>Discord / Zoom / OBS tip:</strong> Select your routed
              output (for example <strong>Voicemeeter Out B1</strong>) as your
              microphone in Discord, Zoom, or OBS to send your processed voice
              everywhere automatically.
            </Alert>

            <Paper
              elevation={0}
              sx={{
                px: 2,
                py: 1.25,
                borderRadius: "10px",
                bgcolor: "#122a4d",
                border: "1px solid rgba(147, 197, 253, 0.16)",
                backgroundImage: "none",
              }}
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.ducks.autoStartEngine !== false}
                    onChange={(_e, checked) =>
                      dispatch(setAutoStartEngine(checked))
                    }
                    sx={{
                      "& .MuiSwitch-switchBase.Mui-checked": {
                        color: DECK_COLORS.ledGreen,
                      },
                      "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                        backgroundColor: DECK_COLORS.green,
                      },
                    }}
                  />
                }
                label={
                  <Box>
                    <Typography
                      variant="body2"
                      sx={{ color: "#f8fafc", fontWeight: 700 }}
                    >
                      Start audio engine automatically when Ducks launches
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                      Recommended so your voice chain is always ready when you open the app.
                    </Typography>
                  </Box>
                }
              />
            </Paper>
          </Box>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          py: 2,
          borderTop: "1px solid rgba(147, 197, 253, 0.14)",
          justifyContent: "space-between",
        }}
      >
        <Button
          onClick={handleSkip}
          data-testid="wizard-skip-button"
          sx={{
            color: "#94a3b8",
            textTransform: "none",
            fontWeight: 600,
            "&:hover": { color: "#e2e8f0" },
          }}
        >
          Skip Setup
        </Button>

        <Box sx={{ display: "flex", gap: 1.25 }}>
          {activeStep > 0 && (
            <Button
              onClick={() => setActiveStep((prev) => prev - 1)}
              variant="outlined"
              sx={{
                textTransform: "none",
                fontWeight: 700,
                borderRadius: "8px",
                borderColor: "rgba(147, 197, 253, 0.3)",
                color: "#dbeafe",
              }}
            >
              Back
            </Button>
          )}
          {activeStep < STEPS.length - 1 ? (
            <Button
              onClick={() => setActiveStep((prev) => prev + 1)}
              variant="contained"
              data-testid="wizard-next-button"
              sx={{
                textTransform: "none",
                fontWeight: 800,
                borderRadius: "8px",
                bgcolor: "#2979ff",
                px: 2.5,
                "&:hover": { bgcolor: "#1d4ed8" },
              }}
            >
              Next
            </Button>
          ) : (
            <Button
              onClick={handleFinish}
              variant="contained"
              startIcon={<RocketLaunchRoundedIcon sx={{ fontSize: 18 }} />}
              data-testid="wizard-finish-button"
              sx={{
                textTransform: "none",
                fontWeight: 800,
                borderRadius: "8px",
                bgcolor: DECK_COLORS.ledGreen,
                color: "#071122",
                px: 2.5,
                "&:hover": { bgcolor: "#16a34a" },
              }}
            >
              Finish &amp; Go Live
            </Button>
          )}
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default OnboardingWizard;
