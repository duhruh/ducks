import DeleteIcon from "@mui/icons-material/Delete";
import MusicNoteIcon from "@mui/icons-material/MusicNote";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import {
  ButtonGroup,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Slider,
} from "@mui/material";
import { Box, styled } from "@mui/system";
import { useEffect } from "react";
import { GlobalHotKeys } from "react-hotkeys";
import Lottie from "react-lottie-player";
import { useAudio } from "react-use";
import ButtonGroupIconButton from "../ButtonGroupIconButton";
import HotKeyEdit from "./HotKeyEdit";
import soundWaveJson from "./soundWave.json";
import { generateSoundKey } from "./utils";

const StyledFlexColumn = styled(Box)(() => ({
  flex: "33.3%",
}));
const StyledActions = styled(Box)(() => ({
  display: "flex",
  flexDirection: "row",
  gap: "10px",
  alignItems: "center",
  //   width: "100%",
}));
const AudioWrap = ({
  index,
  sound,
  onAddKeyBinding,
  currentKeyMap,
  binding,
  onControlsInitialized,
  onDelete,
  currentSoundDevice,
  onSoundVolumeChange,
  onRemoveKeyBinding,
}) => {
  // controls can be used for volume
  // eslint-disable-next-line
  const [audio, state, controls, ref] = useAudio({
    src: "audio://" + sound.path,
    autoPlay: false,
  });

  const play = () => {
    controls.seek(0);
    controls.play();
  };
  const stop = () => {
    controls.pause();
    controls.seek(0);
  };
  const onSetVolume = (e, v) => {
    if (v === sound.volume) {
      return;
    }
    controls.volume(v);
    onSoundVolumeChange(sound, v);
  };
  const soundPlay = generateSoundKey(sound.uuid);

  useEffect(() => {
    // if (state.volume !== sound.volume) {
    //   controls.volume(sound.volume);
    // }
    // controls.volume(sound.volume);
    onControlsInitialized({
      play,
      stop,
    });
  });

  const handlers = {
    [soundPlay]: play,
  };

  const keyMap = {
    [soundPlay]: currentKeyMap[soundPlay],
  };

  if (ref.current !== null) {
    ref.current.setSinkId(currentSoundDevice);
  }

  return (
    <ListItem key={index}>
      <ListItemButton>
        <ListItemIcon>
          {state.playing ? (
            <Lottie
              loop
              animationData={soundWaveJson}
              play
              style={{ width: 50, height: 44 }}
            />
          ) : (
            <MusicNoteIcon />
          )}
        </ListItemIcon>
        <ListItemText primary={sound.path} />

        <GlobalHotKeys
          keyMap={keyMap}
          handlers={handlers}
          allowChanges={true}
        />
        {audio}
        <StyledActions>
          <StyledFlexColumn>
            <Slider
              //   defaultValue={sound.volume}
              value={sound.volume}
              min={0}
              max={1}
              step={0.1}
              onChangeCommitted={onSetVolume}
              sx={{ width: "200px" }}
              data-testid="volume-slider"
            />
          </StyledFlexColumn>
          <StyledFlexColumn>
            <HotKeyEdit
              name={soundPlay}
              currentBinding={binding}
              currentKeyMap={currentKeyMap}
              onAddKeyBinding={onAddKeyBinding}
              onRemoveKeyBinding={onRemoveKeyBinding}
            />
          </StyledFlexColumn>
          <StyledFlexColumn>
            {/* <Box sx={{ minWidth: "500px" }}> */}
            <ButtonGroup>
              <ButtonGroupIconButton
                onClick={play}
                data-testid="play-sound-button"
              >
                <PlayArrowIcon />
              </ButtonGroupIconButton>
              <ButtonGroupIconButton
                onClick={stop}
                data-testid="stop-sound-button"
              >
                <StopIcon />
              </ButtonGroupIconButton>
              <ButtonGroupIconButton
                onClick={onDelete}
                data-testid="delete-sound-button"
              >
                <DeleteIcon />
              </ButtonGroupIconButton>
            </ButtonGroup>
            {/* <Divider sx={{ height: 28, m: 0.5 }} orientation="vertical" /> */}

            {/* </Box> */}
          </StyledFlexColumn>
        </StyledActions>
      </ListItemButton>
    </ListItem>
  );
};

export default AudioWrap;
