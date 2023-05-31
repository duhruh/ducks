import {
  Button,
  Container,
  List,
  ListItem,
  ListItemText,
  TextField,
  Typography,
} from "@mui/material";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import { Component } from "react";

export default class AudioSettings extends Component {
  handleAudioTypeSelected = (e) => {
    this.props.onSetAudioDevice({
      type: e.target.value,
      name: "",
      bufferSize: 0,
      sampleRate: 0,
    });
  };

  onDeviceSelected = (e) => {
    const onlyOne = this.props.audioDevices.filter(
      (device) =>
        device.type === this.props.currentAudioDevice.type &&
        device.name === e.target.value
    );
    // console.log(onlyOne);

    this.props.onSetAudioDevice(onlyOne[0]);
  };

  generateAudioTypes = () => {
    const types = [
      ...new Set(this.props.audioDevices.map((item) => item.type)),
    ];

    return types.map((type, i) => {
      return (
        <MenuItem key={i} value={type}>
          <Typography>{type}</Typography>
        </MenuItem>
      );
    });
  };

  generateAudioDevice = () => {
    return this.props.audioDevices
      .filter((device) => device.type === this.props.currentAudioDevice.type)
      .filter((device) => device.io === "INPUT")
      .map((device, i) => {
        return (
          <MenuItem key={i} value={device.name}>
            <Typography>{device.name}</Typography>
          </MenuItem>
        );
      });
  };

  render() {
    return (
      <Container maxWidth="md">
        <Button
          onClick={this.props.onListDevices}
          data-testid="list-devices-button"
        >
          List Devices
        </Button>
        <List>
          <ListItem>
            <ListItemText>Audio Engine</ListItemText>
            <FormControl sx={{ minWidth: 300 }}>
              <InputLabel id="audio-engine">Engine</InputLabel>
              <Select
                labelId="audio-engine"
                id="audio-engine-select"
                value={this.props.currentAudioDevice.type}
                label="Engine"
                autoWidth
                onChange={this.handleAudioTypeSelected}
                data-testid="audio-engine-select"
              >
                {this.generateAudioTypes()}
              </Select>
            </FormControl>
          </ListItem>
          <ListItem>
            <ListItemText>Devices</ListItemText>
            <FormControl sx={{ minWidth: 300 }}>
              <InputLabel id="audio-devices">Device</InputLabel>
              <Select
                labelId="audio-devices"
                id="audio-devices-select"
                value={this.props.currentAudioDevice.name}
                label="Device"
                autoWidth
                onChange={this.onDeviceSelected}
                data-testid="audio-device-select"
              >
                {this.generateAudioDevice()}
              </Select>
            </FormControl>
          </ListItem>
          <ListItem>
            <ListItemText>Buffer Size</ListItemText>
            <TextField
              value={this.props.currentAudioDevice.bufferSize}
              data-testid="current-device-buffersize"
              disabled
            />
          </ListItem>
          <ListItem>
            <ListItemText>Sample Rate</ListItemText>
            <TextField
              value={this.props.currentAudioDevice.sampleRate}
              data-testid="current-device-sampleRate"
              disabled
            />
          </ListItem>
        </List>
      </Container>
    );
  }
}
