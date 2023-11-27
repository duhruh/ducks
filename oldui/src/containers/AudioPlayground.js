// import {
//     Card,
//     CardContent,
//     Container,
//     Grid,
//     TextField,
//     Typography,
//   } from "@mui/material";
//   import { styled } from "@mui/system";
//   import jwtDecode from "jwt-decode";
import { Component } from "react";
import { connect } from "react-redux";
import {
  inputDeviceFilter,
  outputDeviceFilter,
} from "../components/soundboard/utils";

//   const FlexBasis = styled(Grid)(() => ({}));
class AudioPlayground extends Component {
  state = {
    selectedInput: "default",
    selectedOutput: "default",
    inputs: [],
    outputs: [],
  };
  audio = new Audio();

  getDevices = async () => {
    let devices = await navigator.mediaDevices.enumerateDevices();
    return devices;
  };

  getMedia = async () => {
    const audioCtx = new AudioContext();
    // audioCtx.
    let stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: this.state.selectedInput },
    });
    const microphone = audioCtx.createMediaStreamSource(stream);

    let compressor = new DynamicsCompressorNode(audioCtx, {
      threshold: -50,
      knee: 40,
      ratio: 12,
      attack: 0,
      release: 0.25,
    });
    let filter = new BiquadFilterNode(audioCtx, {
      type: "bandpass",
      frequency: 355,
      gain: 3.0,
      Q: 8.3,
    });
    compressor.connect(filter);

    microphone.connect(filter);

    let dest = audioCtx.createMediaStreamDestination();
    filter.connect(dest);
    // let audio = new Audio();
    this.audio.srcObject = dest.stream;
    this.audio.setSinkId(this.state.selectedOutput);
    this.audio.play();

    // let devices = await this.getOutputDeviceList();
  };
  //https://stackoverflow.com/questions/41863094/how-to-select-destination-output-device-using-web-audio-api
  onSelectedInput = (e) => {
    this.setState({ selectedInput: e.target.value });
  };
  onSelectedOutput = (e) => {
    this.setState({ selectedOutput: e.target.value });
  };
  getSelectOptions = (device, i) => {
    return (
      <option key={i} value={device.deviceId}>
        {device.label}
      </option>
    );
  };
  refreshDeviceList = async () => {
    let devices = await this.getDevices();
    let inputs = devices.filter(inputDeviceFilter);
    let outputs = devices.filter(outputDeviceFilter);
    this.setState({ inputs, outputs });
  };
  stop = () => {
    this.audio.pause();
  };
  render() {
    return (
      <div>
        <section>
          <h3>Input Devices</h3>
          <select onChange={this.onSelectedInput}>
            {this.state.inputs.map(this.getSelectOptions)}
          </select>
          <p>Currently Selected: {this.state.selectedInput}</p>
        </section>

        <section>
          <h3>Output Devices</h3>
          <select onChange={this.onSelectedOutput}>
            {this.state.outputs.map(this.getSelectOptions)}
          </select>
          <p>Currently Selected: {this.state.selectedOutput}</p>
        </section>
        <button onClick={this.refreshDeviceList}>Refresh Device List</button>
        <button onClick={this.getMedia}>Get Media</button>
        <button onClick={this.stop}>Stop</button>
      </div>
    );
  }
}
const mapStateToProps = (state) => {
  return {};
};
const mapDispatchToProps = {};

export default connect(mapStateToProps, mapDispatchToProps)(AudioPlayground);
