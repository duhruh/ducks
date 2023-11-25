import { Container } from "@mui/material";
import List from "@mui/material/List";
import { Box } from "@mui/system";
// import { Scrollbars } from "react-custom-scrollbars";
import { styled } from "@mui/material/styles";
import { GlobalHotKeys } from "react-hotkeys";
import AudioWrap from "./AudioWrap";
import { generateSoundKey, SOUND_STOP_ALL } from "./utils";

const undefinedBinding = { name: "Not defined", sequence: "" };

const Scrollbars = styled(`div`);

const SoundList = ({
  currentKeyMap,
  onAddKeyBinding,
  onDeleteSound,
  sounds,
  onGetStopAll,
  currentSoundDevice,
  onSoundVolumeChange,
  onRemoveKeyBinding,
}) => {
  let soundControls = {};
  const onControlsInitialized = (sound) => (controls) => {
    soundControls[sound.uuid] = controls;
  };
  const onDeleteSoundAndControls = (sound) => () => {
    if (sound.uuid in soundControls) {
      delete soundControls[sound.uuid];
    }

    onDeleteSound(sound);
  };

  const stopAllSounds = () => {
    console.log(soundControls);
    for (const k in soundControls) {
      soundControls[k].stop();
    }
  };

  onGetStopAll(stopAllSounds);

  const generateSound = (sound, index) => {
    let id = generateSoundKey(sound.uuid);
    let binding = Object.assign({}, undefinedBinding);
    if (id in currentKeyMap) {
      binding = currentKeyMap[id];
    }

    return (
      <AudioWrap
        key={index}
        sound={sound}
        index={index}
        binding={binding}
        currentKeyMap={currentKeyMap}
        onAddKeyBinding={onAddKeyBinding}
        onRemoveKeyBinding={onRemoveKeyBinding}
        onControlsInitialized={onControlsInitialized(sound)}
        onDelete={onDeleteSoundAndControls(sound)}
        currentSoundDevice={currentSoundDevice}
        onSoundVolumeChange={onSoundVolumeChange}
      />
    );
  };

  //   let currentStopKeybinding = Object.assign({}, undefinedBinding);
  //   if (SOUND_STOP_ALL in currentKeyMap) {
  //     currentStopKeybinding = currentKeyMap[SOUND_STOP_ALL];
  //   }
  return (
    <Container sx={{ height: "100%" }}>
      <Scrollbars autoHide>
        <Box>
          {/* <Grid>
        <Grid item xs={8}>
          <Button onClick={stopAllSounds}>Stop All</Button>
        </Grid>
      </Grid> */}

          {/* <HotKeyEdit
        name={SOUND_STOP_ALL}
        currentBinding={currentStopKeybinding}
        currentKeyMap={currentKeyMap}
        onAddKeyBinding={onAddKeyBinding}
      /> */}
          <List>{sounds.map(generateSound)}</List>
          <GlobalHotKeys
            keyMap={{ SOUND_STOP_ALL: currentKeyMap[SOUND_STOP_ALL] }}
            handlers={{ SOUND_STOP_ALL: stopAllSounds }}
            allowChanges={true}
          />
        </Box>
      </Scrollbars>
    </Container>
  );
};

export default SoundList;
