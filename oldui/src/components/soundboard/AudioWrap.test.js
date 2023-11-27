import { act, fireEvent, render } from "@testing-library/react";
import AudioWrap from "./AudioWrap";

jest.mock("@mui/material/Slider", () => (props) => {
  // console.log(props);
  const { id, name, min, max, onChangeCommitted } = props;
  return (
    <input
      data-testid={props["data-testid"]}
      type="range"
      id={id}
      name={name}
      min={min}
      max={max}
      onChange={(e) => {
        onChangeCommitted(e, e.target.value);
      }}
    />
  );
});

describe("AudioWrap", () => {
  test("renders", async () => {
    const controls = jest.fn();
    const { getByTestId } = render(
      <AudioWrap
        sound={{ path: "audio.mp3", volume: 1, uuid: "foo" }}
        onControlsInitialized={controls}
        currentKeyMap={{ SOUND_FOO: { sequence: "1" } }}
        binding={{ sequence: "1" }}
      />
    );
    expect(controls).toHaveBeenCalled();
  });
  test("slider changes volume", async () => {
    const controls = jest.fn();
    const onSoundVolumeChange = jest.fn();
    const { getByTestId } = render(
      <AudioWrap
        sound={{ path: "audio.mp3", volume: 1, uuid: "foo" }}
        onControlsInitialized={controls}
        currentKeyMap={{ SOUND_FOO: { sequence: "1" } }}
        binding={{ sequence: "1" }}
        onSoundVolumeChange={onSoundVolumeChange}
      />
    );

    const slider = await getByTestId("volume-slider");

    await act(async () => {
      fireEvent.change(slider, { target: { value: 2 } });
    });

    expect(onSoundVolumeChange).toHaveBeenCalled();
  });

  //   test("play button", async () => {
  //     let controls = {};
  //     const onControls = (c) => {
  //       controls = c;
  //     };
  //     const onSoundVolumeChange = jest.fn();
  //     const { getByTestId } = render(
  //       <AudioWrap
  //         sound={{ path: "audio.mp3", volume: 1, uuid: "foo" }}
  //         onControlsInitialized={onControls}
  //         currentKeyMap={{ SOUND_FOO: { sequence: "1" } }}
  //         binding={{ sequence: "1" }}
  //         onSoundVolumeChange={onSoundVolumeChange}
  //       />
  //     );

  //     const button = await getByTestId("play-sound-button");

  //     fireEvent.click(button);

  //     expect(controls.state.playing).toBeTruthy();
  //   });

  // test("")
});
