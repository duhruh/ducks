import { Button, Paper } from "@mui/material";
import { useTheme } from "@mui/system";
import { Component } from "react";
import { VegaLite } from "react-vega";
import * as vega from "vega";

const granularity = 512;

// const minF = Math.log(20) / Math.log(10);
// const maxF = Math.log(22000) / Math.log(10);
// let range = maxF - minF;

const spec = {
  width: "container",
  height: "container",
  autoSize: {
    type: "fit",
    // contains: "padding",
  },
  mark: {
    type: "area",
    // binSpacing: 0,
    width: null,
    line: {},
    color: {
      x1: 1,
      y1: 1,
      x2: 1,
      y2: 0,
      gradient: "linear",
      stops: [
        {
          offset: 0,
          color: "white",
        },
        {
          offset: 1,
          color: "darkgreen",
        },
      ],
    },
  },
  encoding: {
    x: {
      field: "x",
      type: "quantitative",
      axis: null,
      scale: { domain: [0, granularity - 1] },
    },
    y: {
      field: "y",
      type: "quantitative",
      axis: null,
      scale: { domain: [0, 1] },
    },
  },

  data: {
    name: "data",
  },
  config: {
    autosize: "fit",
    // background: "red",
    padding: "0",
    style: {
      cell: {
        stroke: "transparent",
      },
    },
  },
};

// const granularity = 2048;
// const StyledBar = styled("div")(({ theme }) => ({
//   height: "10px",
//   width: "2px",
//   background: theme.palette.primary.main,
// }));
class SpectrumAnalyzer extends Component {
  state = {
    view: null,
  };

  // constructor(props) {
  //   super(props);
  //   this.whatever = [];
  //   for (let i = 0; i < granularity; i++) {
  //     this.whatever.push(createRef());
  //   }
  // }
  componentWillUnmount = () => {
    this.stop();
  };
  componentDidMount = () => {
    this.start();
  };
  floatToHeight = (f) => {
    let val = f * 200;
    return val + "px";
  };
  onData = (e, data) => {
    // const { sampleRate } = this.props.currentAudioDevice;
    // console.log(sampleRate);
    // console.log(data.data.length);
    let insert = data.data.map((d, i) => {
      // let freq = (i * sampleRate) / granularity;
      // let r = Math.log(freq) / Math.log(10) - minF;
      // console.log(freq);
      return { x: i, y: d };
    });
    const cs = vega
      .changeset()
      .remove(() => {
        return true;
      })
      .insert(insert);

    this.state.view.change("data", cs).run();
  };
  setView = (view) => {
    this.setState({ view });
  };
  onEnd = (e) => {
    console.log(e);
  };
  stop = () => {
    this.props.ducks.SpectrumAnalyserStop();
  };
  start = () => {
    this.props.ducks.registerStreamCallbacks({
      response: this.onData,
      end: this.onEnd,
    });
    if (this.props.isRunning) {
      this.props.ducks.SpectrumAnalyser();
    }
  };
  // generateRefs = () => {
  //   return this.whatever.map((ref, i) => {
  //     return <StyledBar key={i} ref={ref} />;
  //   });
  // };

  coloredSpec = () => {
    let decoratedSpec = {
      ...spec,
    };
    // a.mark.color = this.props.theme.palette.primary.main;
    decoratedSpec.mark.line.color = this.props.theme.palette.primary.dark;
    decoratedSpec.mark.color.stops[0].color =
      this.props.theme.palette.common.white;
    decoratedSpec.mark.color.stops[1].color =
      this.props.theme.palette.primary.main;
    return decoratedSpec;
  };
  getInitalBarData = () => {
    let data = [];
    for (let i = 0; i < granularity; i++) {
      data.push({ x: i, y: 0 });
    }
    return { data };
  };
  debugButtons = () => {
    if (!this.props.debug) {
      return;
    }
    return (
      <div style={{ display: "block" }}>
        <Button onClick={this.stop}>Stop</Button>
        <Button onClick={this.start}>Start</Button>
      </div>
    );
  };
  render() {
    return (
      <div data-testid="spectrum" style={{ width: "100%" }}>
        {this.debugButtons()}
        <Paper sx={{ height: "150px" }}>
          <VegaLite
            renderer={"canvas"}
            spec={this.coloredSpec()}
            data={this.getInitalBarData()}
            onNewView={this.setView}
            style={{ width: "100%", height: "100%" }}
            actions={false}
          />
        </Paper>
      </div>
    );
  }
}

function SpectrumAnalyzerTheme(props) {
  const theme = useTheme();
  return <SpectrumAnalyzer theme={theme} {...props} />;
}
export default SpectrumAnalyzerTheme;
