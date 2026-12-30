import FileUploadIcon from "@mui/icons-material/FileUpload";
import SearchIcon from "@mui/icons-material/Search";
import StopIcon from "@mui/icons-material/Stop";
import SyncIcon from "@mui/icons-material/Sync";
import {
  Backdrop,
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, styled } from "@mui/material/styles";
import { useCallback, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import HotKeyEdit from "../components/soundboard/HotKeyEdit";
import SoundList from "../components/soundboard/SoundList";
import {
  generateSoundKey,
  outputDeviceFilter,
  SOUND_STOP_ALL,
} from "../components/soundboard/utils";
import { generateId } from "../core/utils";
import { removeMidiMappingsForSound } from "../reducers/midi";
import {
  addSoundboardSound,
  deleteSoundboardSound,
  registerSoundKeybinding,
  setPlaybackDevice,
  setPlaybackDevices,
  setSoundVolume,
  unregisterSoundKeybinding,
} from "../reducers/soundboard";
import { soundboardEngine } from "../services/SoundboardEngine";
import { services } from "../store";
import {
  selectDucks,
  selectMixer,
  selectSoundboard,
  useAppDispatch,
} from "../store/hooks";
import type { KeyBinding, SoundItem } from "../types/models";

const CondensedMenuItem = styled(MenuItem)(({ theme }) => ({
  fontSize: theme.typography.subtitle2.fontSize,
}));

const EMPTY_STOP_BINDING: KeyBinding = {
  name: "Not defined",
  sequence: "",
  events: [],
};

const Soundboard = () => {
  const soundboard = useSelector(selectSoundboard, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dispatch = useAppDispatch();
  const routeViaMixer = mixer.enabled && ducks.isRunning;

  const handleNativePlay = useCallback((sound: SoundItem) => {
    void services.audio.PlaySoundboardClip({
      clipId: sound.uuid,
      filePath: sound.path,
      volume: sound.volume,
    });
  }, []);

  const handleNativeStop = useCallback((uuid: string) => {
    void services.audio.StopSoundboardClips({ clipId: uuid });
  }, []);

  const handleNativeStopAll = useCallback(() => {
    void services.audio.StopSoundboardClips({ clipId: "" });
  }, []);
  const [isDragActive, setIsDragActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stopAllRef = useRef<() => void>(() => soundboardEngine.stopAll());

  const updateDeviceList = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices
      .filter(outputDeviceFilter)
      .map((d) => ({ deviceId: d.deviceId, label: d.label || d.deviceId }));
    dispatch(setPlaybackDevices(outputs));
  }, [dispatch]);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList) {
      return;
    }
    Array.from(fileList).forEach((file) => {
      const bridgePath = window.ducksApi?.files?.getPathForFile(file);
      const legacyPath = (file as File & { path?: string }).path;
      const fallbackUrl =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : file.name;
      const resolvedPath = bridgePath || legacyPath || fallbackUrl;
      dispatch(
        addSoundboardSound({
          path: resolvedPath,
          name: file.name,
          uuid: generateId(),
          volume: 0.5,
        })
      );
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files);
    e.target.value = "";
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragActive(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragActive(false);
    addFiles(e.dataTransfer.files);
  };

  const onRemoveKeyBinding = (binding: KeyBinding) => {
    if (binding.name in soundboard.keyMap) {
      void dispatch(unregisterSoundKeybinding(soundboard.keyMap[binding.name]));
    }
  };

  const onAddKeyBinding = (binding: KeyBinding) => {
    onRemoveKeyBinding(binding);
    void dispatch(registerSoundKeybinding(binding));
  };

  const onDeleteSound = (sound: SoundItem) => {
    dispatch(deleteSoundboardSound(sound.uuid));
    dispatch(removeMidiMappingsForSound(sound.uuid));
    const keyName = generateSoundKey(sound.uuid);
    if (keyName in soundboard.keyMap) {
      void dispatch(unregisterSoundKeybinding(soundboard.keyMap[keyName]));
    }
  };

  const filteredSounds = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return soundboard.sounds;
    }
    return soundboard.sounds.filter((s) => {
      const name = s.name || s.path.split(/[\\/]/).pop() || s.path;
      return name.toLowerCase().includes(query) || s.path.toLowerCase().includes(query);
    });
  }, [soundboard.sounds, searchQuery]);

  const stopBinding = soundboard.keyMap[SOUND_STOP_ALL] ?? EMPTY_STOP_BINDING;

  return (
    <Box
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      sx={{
        display: "flex",
        flexDirection: "column",
        padding: "16px 20px",
        gap: 2,
        height: "100%",
        background: "#16325b",
        boxSizing: "border-box",
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        hidden
        onChange={handleFileChange}
        data-testid="drop-input"
      />

      {/* Top studio bar */}
      <Paper
        elevation={0}
        sx={{
          p: "12px 16px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1.5,
          background: "#1d3f73",
          border: "1px solid rgba(147, 197, 253, 0.18)",
          borderRadius: "12px",
          boxShadow: "0 6px 18px rgba(4, 14, 30, 0.35)",
          backgroundImage: "none",
        }}
      >
        {/* Output device selector + refresh */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel
              id="output-device-label"
              data-testid="output-device-selector"
              sx={{ color: "#94a3b8" }}
            >
              Output Device
            </InputLabel>
            <Select
              labelId="output-device-label"
              id="playback-output-device-selector"
              value={soundboard.playbackDevice}
              label="Output Device"
              onChange={(e) => dispatch(setPlaybackDevice(e.target.value))}
              sx={{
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
              }}
            >
              {soundboard.devices.map((d) => (
                <CondensedMenuItem key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </CondensedMenuItem>
              ))}
            </Select>
          </FormControl>
          <Tooltip title="Refresh output devices">
            <IconButton
              onClick={() => void updateDeviceList()}
              size="small"
              aria-label="refresh devices"
              sx={{
                color: "#b6cbe6",
                bgcolor: "#102544",
                border: "1px solid rgba(147, 197, 253, 0.2)",
                borderRadius: "8px",
                p: 1,
                "&:hover": {
                  color: "#ffd43b",
                  borderColor: alpha("#ffd43b", 0.45),
                },
              }}
            >
              <SyncIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Clip search input */}
        <TextField
          size="small"
          placeholder="Filter clips..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 17, color: "#64748b" }} />
              </InputAdornment>
            ),
          }}
          sx={{
            flexGrow: 1,
            minWidth: 180,
            maxWidth: 320,
            "& .MuiOutlinedInput-root": {
              bgcolor: "#102544",
              color: "#f8fafc",
              borderRadius: "8px",
              "& fieldset": {
                borderColor: "rgba(147, 197, 253, 0.2)",
              },
              "&:hover fieldset": {
                borderColor: "rgba(96, 165, 250, 0.45)",
              },
              "&.Mui-focused fieldset": {
                borderColor: "#2979ff",
              },
            },
          }}
        />

        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, ml: "auto", flexWrap: "wrap" }}>
          {routeViaMixer && (
            <Chip
              size="small"
              label="Routed via Studio Mixer"
              sx={{
                height: 24,
                fontSize: "0.7rem",
                fontWeight: 700,
                bgcolor: "rgba(34, 197, 94, 0.14)",
                color: "#4ade80",
                border: "1px solid rgba(34, 197, 94, 0.35)",
              }}
            />
          )}
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="contained"
            startIcon={<FileUploadIcon />}
            sx={{
              bgcolor: "#2979ff",
              color: "#f8fafc",
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "8px",
              height: 36,
              px: 2,
              "&:hover": { bgcolor: "#1d4ed8" },
            }}
          >
            Add Sounds
          </Button>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              px: 1,
              py: 0.85,
              borderRadius: "10px",
              bgcolor: alpha("#f43f5e", 0.08),
              border: `1px solid ${alpha("#f43f5e", 0.25)}`,
            }}
          >
            <Button
              onClick={() => stopAllRef.current()}
              variant="contained"
              startIcon={<StopIcon />}
              sx={{
                bgcolor: "#f43f5e",
                color: "#fff",
                fontWeight: 700,
                textTransform: "none",
                borderRadius: "7px",
                height: 34,
                px: 1.75,
                boxShadow: "0 0 14px rgba(244, 63, 94, 0.35)",
                "&:hover": {
                  bgcolor: "#e11d48",
                },
              }}
            >
              Stop All
            </Button>
            <HotKeyEdit
              compact
              name={SOUND_STOP_ALL}
              currentBinding={stopBinding}
              currentKeyMap={soundboard.keyMap}
              onAddKeyBinding={onAddKeyBinding}
              onRemoveKeyBinding={onRemoveKeyBinding}
              helperText="Stop all hotkey"
            />
          </Box>
        </Box>
      </Paper>

      {/* Pad Grid */}
      <Box sx={{ flex: "1 1 auto", minHeight: 0 }}>
        <SoundList
          sounds={filteredSounds}
          allSounds={soundboard.sounds}
          onDeleteSound={onDeleteSound}
          onAddKeyBinding={onAddKeyBinding}
          onRemoveKeyBinding={onRemoveKeyBinding}
          currentKeyMap={soundboard.keyMap}
          onGetStopAll={(fn) => {
            stopAllRef.current = fn;
          }}
          currentSoundDevice={soundboard.playbackDevice}
          onNativePlay={routeViaMixer ? handleNativePlay : undefined}
          onNativeStop={routeViaMixer ? handleNativeStop : undefined}
          onNativeStopAll={routeViaMixer ? handleNativeStopAll : undefined}
          onSoundVolumeChange={(uuid, volume) =>
            dispatch(setSoundVolume({ uuid, volume }))
          }
        />
      </Box>

      {/* Drag & drop overlay */}
      <Backdrop
        open={isDragActive}
        sx={{
          zIndex: (theme) => theme.zIndex.modal + 1,
          bgcolor: "rgba(7, 17, 34, 0.82)",
          backdropFilter: "blur(6px)",
          pointerEvents: "none",
        }}
      >
        <Box
          sx={{
            textAlign: "center",
            px: 8,
            py: 6,
            borderRadius: "18px",
            bgcolor: "#1d3f73",
            border: "2px dashed #ffd43b",
            boxShadow: "0 0 40px rgba(255, 212, 59, 0.25)",
          }}
        >
          <FileUploadIcon sx={{ fontSize: 64, color: "#ffd43b", mb: 1.5 }} />
          <Typography variant="h5" sx={{ color: "#f1f5f9", fontWeight: 700, mb: 0.5 }}>
            Drop audio files here
          </Typography>
          <Typography variant="body2" sx={{ color: "#94a3b8" }}>
            Release to add clips to the soundboard deck
          </Typography>
        </Box>
      </Backdrop>
    </Box>
  );
};

export default Soundboard;
