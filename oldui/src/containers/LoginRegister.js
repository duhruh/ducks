import { Button, Card, Container, TextField, Typography } from "@mui/material";
import { Box, styled } from "@mui/system";
import { Component } from "react";
import { connect } from "react-redux";
import { Redirect } from "react-router";
import { setAuthUser, setAuthUserToken, setCredentials } from "../actions";
import { withServices } from "../providers/serviceContext";

const StyledLoginRegister = styled(Box)(({ theme }) => ({
  height: "100%",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  background: theme.palette.primary.main,
}));

const LoginRegisterCard = styled(Card)(({ theme }) => ({
  padding: "50px",
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
}));

const SideBySideBox = styled(Box)(({ theme }) => ({
  flex: 1,
}));

const LoginRegisterButton = styled(Button)(({ theme }) => ({
  marginTop: 3,
  marginBottom: 2,
}));
class LoginRegister extends Component {
  state = {
    isRegister: false,
  };
  formSubmit = async (event) => {
    event.preventDefault();
    let data = new FormData(event.currentTarget);

    // we sha-512 the password so the users plain text password
    // never leaves the system
    let response = await this.digestPassword(data.get("password"));
    data.set("password", response);

    if (this.state.isRegister) {
      this.register(data);
    } else {
      this.login(data);
    }
  };

  login = async (data) => {
    const { body } = await this.props.services.auth.loginUser({
      user: {
        email: data.get("email"),
        username: data.get("username"),
        password: data.get("password"),
      },
    });

    this.props.setCredentials(data.get("email"), data.get("password"));
    this.props.services.graph.setAccessToken(body.accessToken.token);
    this.props.setAuthUserToken(body.accessToken.token);
  };

  register = async (data) => {
    const { body } = await this.props.services.auth.createUser({
      user: {
        email: data.get("email"),
        username: data.get("username"),
        password: data.get("password"),
      },
    });
    //update user
    this.props.setAuthUser(body.user);
    this.login(data);
  };

  digestPassword = async (password) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const buffer = await crypto.subtle.digest("SHA-512", data);

    // now convert the buffer to a hex string
    const uint8 = new Uint8Array(buffer);
    return [...uint8].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
  toggleForm = () => {
    this.setState({ isRegister: !this.state.isRegister });
  };
  render() {
    if (this.props.auth.isLoggedIn) {
      return <Redirect to="/dashboard" />;
    }

    return (
      <StyledLoginRegister data-testid="login-register">
        <Container sx={{}} component="main" maxWidth="md">
          <LoginRegisterCard elevation={5}>
            <SideBySideBox>
              <Typography variant="h3" color="primary">
                ducks
              </Typography>
              <Typography variant="p">Something about sound here.</Typography>
            </SideBySideBox>
            <SideBySideBox>
              <Box
                component="form"
                onSubmit={this.formSubmit}
                data-testid="login-register-form"
              >
                <Typography variant="h5" data-testid="login-register-text">
                  {this.state.isRegister ? "Register" : "Login"}
                </Typography>
                <TextField
                  label="Email"
                  autoComplete="email"
                  name="email"
                  required
                  fullWidth
                  autoFocus
                  margin="normal"
                  data-testid="email-textbox"
                />
                {this.state.isRegister ? (
                  <TextField
                    label="Username"
                    required
                    fullWidth
                    name="username"
                    margin="normal"
                    data-testid="username-textbox"
                  />
                ) : null}
                <TextField
                  label="Password"
                  required
                  fullWidth
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  margin="normal"
                  data-testid="password-textbox"
                />

                <LoginRegisterButton
                  type="submit"
                  fullWidth
                  variant="contained"
                  data-testid="login-register-button"
                >
                  {this.state.isRegister ? "Register" : "Login"}
                </LoginRegisterButton>
              </Box>
              <Button
                type="link"
                onClick={this.toggleForm}
                size="small"
                data-testid="login-register-switch-button"
              >
                {this.state.isRegister
                  ? "Have an account? Login."
                  : "Don't have an account? Register."}
              </Button>
            </SideBySideBox>
          </LoginRegisterCard>
        </Container>
      </StyledLoginRegister>
    );
  }
}

const mapDispatchToProps = {
  setAuthUser,
  setAuthUserToken,
  setCredentials,
};
const mapStateToProps = (state) => {
  return {
    auth: state.auth,
  };
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withServices(LoginRegister));
