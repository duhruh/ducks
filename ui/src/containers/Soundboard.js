import FileUploadIcon from "@mui/icons-material/FileUpload";
import StopIcon from "@mui/icons-material/Stop";
import SyncIcon from "@mui/icons-material/Sync";
import {
  Backdrop,
  Button,
  Container,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Typography,
} from "@mui/material";
import { styled } from "@mui/system";
import { Component } from "react";
import Dropzone from "react-dropzone";
import { connect } from "react-redux";
import { v4 as uuid } from "uuid";
import {
  addSoundboardSound,
  deleteKeyMap,
  deleteSoundboardSound,
  setKeyMap,
  setPlaybackDevice,
  setPlaybackDevices,
  setSoundVolume,
} from "../actions";
import HotKeyEdit from "../components/soundboard/HotKeyEdit";
import SoundList from "../components/soundboard/SoundList";
import {
  SOUND_STOP_ALL,
  generateSoundKey,
  outputDeviceFilter,
} from "../components/soundboard/utils";

const CondensedMenuItem = styled(MenuItem)(({ theme }) => ({
  fontSize: theme.typography.subtitle2.fontSize,
}));

const StyledSoundboard = styled(Grid, {
  shouldForwardProp: (prop) =>
    !["isDragReject", "isFocused", "isDragAccept", "isDragActive"].includes(
      prop
    ),
})(({ theme, isFocused, isDragAccept, isDragActive }) => ({
  // border: getBorder(isDragActive),
  "&:focus": {
    outline: "none",
  },
  paddingTop: "30px",
  height: "100%",
}));

class Soundboard extends Component {
  stopAllSounds = Function.prototype;

  getOutputDeviceList = async () => {
    let devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter(outputDeviceFilter);
  };

  setOutputDeviceList = async () => {
    let outputDevices = await this.getOutputDeviceList();

    this.props.setPlaybackDevices(
      outputDevices.map((d) => ({ deviceId: d.deviceId, label: d.label }))
    );
  };

  updateDeviceList = () => {
    this.setOutputDeviceList();
  };

  getDeviceList = () => {
    return this.props.soundboard.devices.map((d, i) => (
      <CondensedMenuItem key={i} value={d.deviceId}>
        {d.label}
      </CondensedMenuItem>
    ));
  };

  onDrop = (files) => {
    files.forEach((f) => {
      this.props.addSoundboardSound({
        path: f.path,
        uuid: uuid(),
        volume: 0.5,
      });
    });
  };

  onDeleteSound = (sound) => {
    this.props.deleteSoundboardSound(sound);

    const name = generateSoundKey(sound.uuid);
    this.onRemoveKeyBinding({ name });
  };
  onRemoveKeyBinding = (binding) => {
    if (binding.name in this.props.soundboard.keyMap) {
      this.props.deleteKeyMap(this.props.soundboard.keyMap[binding.name]);
    }
  };
  onAddKeyBinding = (binding) => {
    this.onRemoveKeyBinding(binding);

    this.props.setKeyMap(binding);
  };
  onGetStopAll = (fn) => {
    this.stopAllSounds = fn;
  };
  onUpdateOutputDevice = (e) => {
    this.props.setPlaybackDevice(e.target.value);
  };

  dropZone = (props) => {
    let {
      getRootProps,
      getInputProps,
      isFocused,
      isDragAccept,
      isDragReject,
      isDragActive,
      open,
    } = props;

    // console.log("Application Keymap", getApplicationKeyMap());
    // console.log("Redux Keymap", this.props.soundboard.keyMap);

    let currentStopKeybinding = { name: "Not defined", sequence: "" };
    if (SOUND_STOP_ALL in this.props.soundboard.keyMap) {
      currentStopKeybinding = this.props.soundboard.keyMap[SOUND_STOP_ALL];
    }
    const rootProps = getRootProps({
      isFocused,
      isDragAccept,
      isDragReject,
      isDragActive,
    });
    return (
      <StyledSoundboard
        container
        direction="column"
        alignItems="stretch"
        {...rootProps}
      >
        <Grid item>
          <input {...getInputProps()} data-testid="drop-input" />
          <Container>
            <Paper
              sx={{
                p: "2px 4px",
                display: "flex",
                alignItems: "center",
                width: 400,
              }}
              elevation={0}
            >
              <FormControl sx={{ minWidth: "100px" }}>
                <InputLabel
                  id="output-device-label"
                  data-testid="output-device-selector"
                >
                  Output Device
                </InputLabel>
                <Select
                  labelId="output-device-label"
                  id="playback-output-device-selector"
                  value={this.props.soundboard.playbackDevice}
                  label="Output Device"
                  onChange={this.onUpdateOutputDevice}
                >
                  {this.getDeviceList()}
                </Select>
              </FormControl>

              <IconButton
                onClick={this.updateDeviceList}
                size="large"
                variant="contained"
              >
                <SyncIcon fontSize="inherit" />
              </IconButton>
            </Paper>
            <Grid
              container
              sx={{ paddingTop: "40px" }}
              spacing={{ xs: 2, md: 4, xl: 1 }}
              columns={{ xs: 3, sm: 3, md: 3 }}
            >
              <Grid item xl={4}>
                <Button
                  onClick={open}
                  variant="contained"
                  endIcon={<FileUploadIcon />}
                >
                  Upload
                </Button>
              </Grid>
              <Grid item xl={4}>
                <Button
                  onClick={this.stopAllSounds}
                  variant="contained"
                  color="error"
                  endIcon={<StopIcon />}
                >
                  Stop All
                </Button>
              </Grid>
              <Grid item xl={4}>
                <HotKeyEdit
                  name={SOUND_STOP_ALL}
                  currentBinding={currentStopKeybinding}
                  currentKeyMap={this.props.soundboard.keyMap}
                  onAddKeyBinding={this.onAddKeyBinding}
                  helperText="Stop all sounds keybinding"
                  onRemoveKeyBinding={this.onRemoveKeyBinding}
                />
              </Grid>
            </Grid>
          </Container>
        </Grid>
        <Grid item sx={{ flex: "1 1 auto" }}>
          <SoundList
            sounds={this.props.soundboard.sounds}
            onDeleteSound={this.onDeleteSound}
            onAddKeyBinding={this.onAddKeyBinding}
            onRemoveKeyBinding={this.onRemoveKeyBinding}
            currentKeyMap={this.props.soundboard.keyMap}
            onGetStopAll={this.onGetStopAll}
            currentSoundDevice={this.props.soundboard.playbackDevice}
            onSoundVolumeChange={this.props.setSoundVolume}
          />
        </Grid>
        <Backdrop open={isDragActive}>
          <Paper sx={{ textAlign: "center", padding: "30px" }}>
            <Container>
              <FileUploadIcon sx={{ fontSize: "100px" }} />
              <Typography variant="h4">Drop a sound file here</Typography>
            </Container>
          </Paper>
        </Backdrop>
      </StyledSoundboard>
    );
  };
  render() {
    return (
      <Dropzone noClick={true} onDrop={this.onDrop}>
        {this.dropZone}
      </Dropzone>
    );
  }
}

const mapStateToProps = (state) => ({
  soundboard: state.soundboard,
});
const mapDispatchToProps = {
  addSoundboardSound,
  deleteSoundboardSound,
  deleteKeyMap,
  setKeyMap,
  setPlaybackDevice,
  setSoundVolume,
  setPlaybackDevices,
};

export default connect(mapStateToProps, mapDispatchToProps)(Soundboard);
