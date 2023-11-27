import {
  Card,
  CardContent,
  Container,
  Grid,
  TextField,
  Typography,
} from "@mui/material";
import { styled } from "@mui/system";
import jwtDecode from "jwt-decode";
import { Component } from "react";
import { connect } from "react-redux";

const FlexBasis = styled(Grid)(() => ({}));
class Account extends Component {
  state = {
    timeLeft: {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    },
  };
  email = () => {
    const token = jwtDecode(this.props.auth.token);

    return token.email;
  };
  username = () => {
    const token = jwtDecode(this.props.auth.token);

    return token.username;
  };
  padDigit = (digit) => {
    return digit < 10 ? 0 + "" + digit : digit;
  };
  expires = () => {
    // const token = jwtDecode(this.props.auth.token);

    // let tokenExp = new Date(token.exp * 1000);

    // return tokenExp;
    const { timeLeft } = this.state;

    const hours = this.padDigit(timeLeft.hours);
    const minutes = this.padDigit(timeLeft.minutes);
    const seconds = this.padDigit(timeLeft.seconds);
    return [hours + "h", minutes + "m", seconds + "s"].join(":");
  };
  calculateTimeLeft = () => {
    const token = jwtDecode(this.props.auth.token);

    let difference = +new Date(token.exp * 1000) - +new Date();

    let timeLeft = {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    };

    if (difference > 0) {
      timeLeft = {
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((difference / 1000 / 60) % 60),
        seconds: Math.floor((difference / 1000) % 60),
      };
    }

    this.setState({ timeLeft });
  };
  componentDidMount = () => {
    this.interval = setInterval(this.calculateTimeLeft, 1000);
  };
  componentWillUnmount = () => {
    clearInterval(this.interval);
  };

  render() {
    return (
      <Container sx={{ flexGrow: 1 }} data-testid="account-settings-page">
        <Card elevation={0}>
          <CardContent>
            <Typography variant="h4">Account Settings</Typography>
          </CardContent>
        </Card>
        <Container>
          <Grid container spacing={1} columns={2} sx={{ marginTop: 0 }}>
            <FlexBasis item xl={4} lg={1}>
              <Typography>Email</Typography>
            </FlexBasis>
            <FlexBasis item xl={8} lg={1}>
              <TextField fullWidth value={this.email()} disabled />
            </FlexBasis>
            <FlexBasis item xl={4} lg={1}>
              <Typography>Username</Typography>
            </FlexBasis>
            <FlexBasis item xl={8} lg={1}>
              <TextField fullWidth value={this.username()} disabled />
            </FlexBasis>
            <FlexBasis item xl={4} lg={1}>
              <Typography>Session Expires</Typography>
            </FlexBasis>
            <FlexBasis item xl={8} lg={1}>
              <TextField
                fullWidth
                value={this.expires()}
                disabled
                data-testid="expires-in"
              />
            </FlexBasis>
          </Grid>
        </Container>
      </Container>
    );
  }
}
const mapStateToProps = (state) => {
  return { auth: state.auth };
};
export default connect(mapStateToProps, {})(Account);
