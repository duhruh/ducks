import { act, fireEvent, render, screen } from "@testing-library/react";
import AudioSettings from "./AudioSettings";

// jest.mock("@mui/material/Select", () => (props) => {
//   const { id, name, onChange, value, labelId } = props;
//   console.log(id, labelId, onChange);
//   return (
//     <input
//       data-testid={props["data-testid"]}
//       type="text"
//       id={id}
//       name={name}
//       value={value}
//       onChange={(e) => {
//         console.log("what");
//         onChange(e);
//       }}
//     />
//   );
// });

// jest.mock("@mui/material/TextField", () => (props) => {
//   const { id, name, value } = props;
//   return (
//     <input
//       data-testid={props["data-testid"]}
//       id={id}
//       name={name}
//       value={value}
//       type="text"
//       onChange={Function.prototype}
//     />
//   );
// });
describe("AudioSettings", () => {
  test("renders", async () => {
    const audioDevices = [{ type: "asio", io: "INPUT", name: "my cool mic" }];
    const currentAudioDevice = {
      type: "asio",
      name: "my cool mic",
      bufferSize: 512,
      sampleRate: 512,
    };
    render(
      <AudioSettings
        onListDevices={Function.prototype}
        audioDevices={audioDevices}
        currentAudioDevice={currentAudioDevice}
        onSetAudioDevice={Function.prototype}
      />
    );

    const engineSelect = await screen.findByTestId("audio-engine-select");
    expect(engineSelect.querySelector("input")).toHaveValue("asio");

    const deviceSelect = await screen.findByTestId("audio-device-select");
    expect(deviceSelect.querySelector("input")).toHaveValue("my cool mic");

    const bufferSize = await screen.findByTestId("current-device-buffersize");
    expect(bufferSize.querySelector("input")).toHaveValue("512");
    const sampleRate = await screen.findByTestId("current-device-sampleRate");
    expect(sampleRate.querySelector("input")).toHaveValue("512");
  });

  test("type selected", async () => {
    const audioDevices = [
      { type: "asio", io: "INPUT", name: "my cool mic" },
      { type: "something", io: "INPUT", name: "my cool something mic" },
    ];
    const currentAudioDevice = {
      type: "",
      name: "",
      bufferSize: 0,
      sampleRate: 0,
    };
    const onSetAudioDevice = jest.fn();
    //   act(() => {
    render(
      <AudioSettings
        onListDevices={Function.prototype}
        audioDevices={audioDevices}
        currentAudioDevice={currentAudioDevice}
        onSetAudioDevice={onSetAudioDevice}
      />
    );
    //   });

    const select = await screen.findByTestId("audio-engine-select");
    expect(select).toBeInTheDocument();

    // const selectNode = select.childNodes[0].childNodes[0];
    fireEvent.mouseDown(select.firstChild);
    await act(async () => {
      // select.getAllByRole("option")[1].click();
      screen.getAllByRole("option")[1].click();
    });

    expect(onSetAudioDevice).toHaveBeenCalled();
  });

  test("device selected", async () => {
    const audioDevices = [
      { type: "asio", io: "INPUT", name: "my cool mic" },
      { type: "something", io: "INPUT", name: "my cool something mic" },
    ];
    const currentAudioDevice = {
      type: "asio",
      name: "",
      bufferSize: 0,
      sampleRate: 0,
    };
    const onSetAudioDevice = jest.fn();
    //   act(() => {
    render(
      <AudioSettings
        onListDevices={Function.prototype}
        audioDevices={audioDevices}
        currentAudioDevice={currentAudioDevice}
        onSetAudioDevice={onSetAudioDevice}
      />
    );
    //   });

    const select = await screen.findByTestId("audio-device-select");
    expect(select).toBeInTheDocument();

    // const selectNode = select.childNodes[0].childNodes[0];
    fireEvent.mouseDown(select.firstChild);
    await act(async () => {
      // select.getAllByRole("option")[1].click();
      screen.getAllByRole("option")[0].click();
    });

    expect(onSetAudioDevice).toHaveBeenCalled();
  });

  test("device selected - multiple", async () => {
    const audioDevices = [
      { type: "asio", io: "INPUT", name: "my cool mic" },
      { type: "something", io: "INPUT", name: "my cool something mic" },
      { type: "something", io: "OUTPUT", name: "my cool something mic" },
    ];
    const currentAudioDevice = {
      type: "something",
      name: "",
      bufferSize: 0,
      sampleRate: 0,
    };
    const onSetAudioDevice = jest.fn();
    //   act(() => {
    render(
      <AudioSettings
        onListDevices={Function.prototype}
        audioDevices={audioDevices}
        currentAudioDevice={currentAudioDevice}
        onSetAudioDevice={onSetAudioDevice}
      />
    );
    //   });

    const select = await screen.findByTestId("audio-device-select");
    expect(select).toBeInTheDocument();

    // const selectNode = select.childNodes[0].childNodes[0];
    fireEvent.mouseDown(select.firstChild);
    await act(async () => {
      // select.getAllByRole("option")[1].click();
      screen.getAllByRole("option")[0].click();
    });

    expect(onSetAudioDevice).toHaveBeenCalled();
  });
});
