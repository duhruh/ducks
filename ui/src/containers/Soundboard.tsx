import FileUploadIcon from "@mui/icons-material/FileUpload";
import StopIcon from "@mui/icons-material/Stop";
import SyncIcon from "@mui/icons-material/Sync";
import {
  Backdrop,
  Box,
  Button,
  Container,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useCallback, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { shallowEqual, useSelector } from "react-redux";
import HotKeyEdit from "../components/soundboard/HotKeyEdit";
import SoundList from "../components/soundboard/SoundList";
import {
  generateSoundKey,
  outputDeviceFilter,
  SOUND_STOP_ALL,
} from "../components/soundboard/utils";
import { generateId } from "../core/utils";
import {
  addSoundboardSound,
  deleteSoundboardSound,
  registerSoundKeybinding,
  setPlaybackDevice,
  setPlaybackDevices,
  setSoundVolume,
  unregisterSoundKeybinding,
} from "../reducers/soundboard";
import { selectSoundboard, useAppDispatch } from "../store/hooks";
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
  const dispatch = useAppDispatch();
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stopAllRef = useRef<() => void>(() => {});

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
      const electronPath = (file as File & { path?: string }).path;
      dispatch(
        addSoundboardSound({
          path: electronPath || file.name,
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

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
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
    const keyName = generateSoundKey(sound.uuid);
    if (keyName in soundboard.keyMap) {
      void dispatch(unregisterSoundKeybinding(soundboard.keyMap[keyName]));
    }
  };

  const stopBinding = soundboard.keyMap[SOUND_STOP_ALL] ?? EMPTY_STOP_BINDING;

  return (
    <Box
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      sx={{
        display: "flex",
        flexDirection: "column",
        paddingTop: "30px",
        height: "100%",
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
      <Container>
        <Paper
          sx={{
            p: "2px 4px",
            display: "flex",
            alignItems: "center",
            width: 420,
            gap: 1,
          }}
          elevation={0}
        >
          <FormControl sx={{ minWidth: "240px" }}>
            <InputLabel id="output-device-label" data-testid="output-device-selector">
              Output Device
            </InputLabel>
            <Select
              labelId="output-device-label"
              id="playback-output-device-selector"
              value={soundboard.playbackDevice}
              label="Output Device"
              onChange={(e) => dispatch(setPlaybackDevice(e.target.value))}
            >
              {soundboard.devices.map((d) => (
                <CondensedMenuItem key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </CondensedMenuItem>
              ))}
            </Select>
          </FormControl>
          <IconButton onClick={() => void updateDeviceList()} size="large" aria-label="refresh devices">
            <SyncIcon fontSize="inherit" />
          </IconButton>
        </Paper>

        <Box sx={{ display: "flex", gap: 2, alignItems: "flex-start", mt: 4, mb: 2 }}>
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="contained"
            endIcon={<FileUploadIcon />}
          >
            Upload
          </Button>
          <Button
            onClick={() => stopAllRef.current()}
            variant="contained"
            color="error"
            endIcon={<StopIcon />}
          >
            Stop All
          </Button>
          <Box>
            <HotKeyEdit
              name={SOUND_STOP_ALL}
              currentBinding={stopBinding}
              currentKeyMap={soundboard.keyMap}
              onAddKeyBinding={onAddKeyBinding}
              onRemoveKeyBinding={onRemoveKeyBinding}
              helperText="Stop all sounds keybinding"
            />
          </Box>
        </Box>
      </Container>

      <Box sx={{ flex: "1 1 auto", minHeight: 0 }}>
        <SoundList
          sounds={soundboard.sounds}
          onDeleteSound={onDeleteSound}
          onAddKeyBinding={onAddKeyBinding}
          onRemoveKeyBinding={onRemoveKeyBinding}
          currentKeyMap={soundboard.keyMap}
          onGetStopAll={(fn) => {
            stopAllRef.current = fn;
          }}
          currentSoundDevice={soundboard.playbackDevice}
          onSoundVolumeChange={(uuid, volume) =>
            dispatch(setSoundVolume({ uuid, volume }))
          }
        />
      </Box>

      <Backdrop open={isDragActive} sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}>
        <Paper sx={{ textAlign: "center", padding: "30px" }}>
          <Container>
            <FileUploadIcon sx={{ fontSize: "100px" }} />
            <Typography variant="h4">Drop a sound file here</Typography>
          </Container>
        </Paper>
      </Backdrop>
    </Box>
  );
};

export default Soundboard;
