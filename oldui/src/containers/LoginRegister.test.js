import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import { Route, Switch } from "react-router-dom";
import { configureServicesSingleton } from "../services/configureServices";
import configureStore from "../store";
import { Harness } from "../testing";
import LoginRegister from "./LoginRegister";

const Dashboard = () => {
  return <div data-testid="dashboard">Dashboard</div>;
};
jest.mock("@mui/material/TextField", () => (props) => {
  // console.log(props);
  const { id, name } = props;
  return (
    <input
      data-testid={props["data-testid"]}
      type="range"
      id={id}
      name={name}
      type="text"
    />
  );
});

describe("LoginRegister", () => {
  beforeEach(() => {
    cleanup();
  });
  test("renders", async () => {
    const { store, persistor } = configureStore({});
    act(() => {
      render(
        <Harness store={store} persistor={persistor}>
          <LoginRegister />
        </Harness>
      );
    });
    expect(await screen.findByTestId("login-register")).toBeInTheDocument();
    persistor.purge();
  });

  test("redirects to dashboard if logged in", async () => {
    const { store, persistor } = configureStore({
      auth: {
        isLoggedIn: true,
      },
    });
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/login"] } }}
        >
          <Switch>
            <Route name="dash" path="/dashboard" component={Dashboard} />
            <Route path="/login" component={LoginRegister} />
          </Switch>
        </Harness>
      );
    });

    expect(await screen.findByTestId("dashboard")).toBeInTheDocument();
    persistor.purge();
  });

  test("allows you to switch between login and register forms", async () => {
    const { store, persistor } = configureStore({});
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/login"] } }}
        >
          <LoginRegister />
        </Harness>
      );
    });

    expect(await screen.findByTestId("login-register-text")).toHaveTextContent(
      "Login"
    );
    expect(
      await screen.findByTestId("login-register-button")
    ).toHaveTextContent("Login");
    const switchButton = await screen.findByTestId(
      "login-register-switch-button"
    );
    expect(switchButton).toHaveTextContent("Don't have an account? Register.");

    await act(async () => {
      fireEvent.click(switchButton);
    });

    expect(await screen.findByTestId("login-register-text")).toHaveTextContent(
      "Register"
    );
    expect(
      await screen.findByTestId("login-register-button")
    ).toHaveTextContent("Register");
    persistor.purge();
  });

  test("logs in a user", async () => {
    const { store, persistor } = configureStore({});
    let services = configureServicesSingleton(
      {
        auth: {
          token: store.getState().auth.token,
          endpoint: store.getState().settings.ducks.endpoints.auth,
        },
        graph: {
          token: store.getState().auth.token,
          endpoint: store.getState().settings.ducks.endpoints.graph,
        },
      },
      true
    );

    const mockLoginUser = jest.fn();
    const mockSetAccessToken = jest.fn();
    mockLoginUser.mockResolvedValue({ body: { accessToken: "123" } });
    services.auth.loginUser = mockLoginUser;
    services.graph.setAccessToken = mockSetAccessToken;
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          services={services}
          extraProps={{ routerProps: { initialEntries: ["/login"] } }}
        >
          <LoginRegister />
        </Harness>
      );
    });

    const form = await screen.findByTestId("login-register-form");
    const emailTextBox = await screen.findByTestId("email-textbox");
    const passwordTextBox = await screen.findByTestId("password-textbox");

    expect(form).toBeInTheDocument();
    expect(emailTextBox).toBeInTheDocument();
    expect(passwordTextBox).toBeInTheDocument();

    await act(async () => {
      // emailTextBox.simulate
      fireEvent.change(emailTextBox, { target: { value: "foo@logsin.com" } });
      fireEvent.change(passwordTextBox, { target: { value: "password" } });
      fireEvent.submit(form);
    });

    expect(mockLoginUser).toHaveBeenCalled();
    expect(mockSetAccessToken).toHaveBeenCalled();
    persistor.purge();
    // cleanup();
  });

  test("registers a new user", async () => {
    const { store, persistor } = configureStore({
      auth: {
        isLoggedIn: false,
      },
    });
    let services = configureServicesSingleton(
      {
        auth: {
          token: store.getState().auth.token,
          endpoint: store.getState().settings.ducks.endpoints.auth,
        },
        graph: {
          token: store.getState().auth.token,
          endpoint: store.getState().settings.ducks.endpoints.graph,
        },
      },
      true
    );

    const mockCreateUser = jest.fn();
    const mockSetAccessToken = jest.fn();
    const mockLoginUser = jest.fn();
    mockCreateUser.mockResolvedValue({ body: { user: {} } });
    mockLoginUser.mockResolvedValue({ body: { accessToken: "123" } });
    services.auth.loginUser = mockLoginUser;
    services.auth.createUser = mockCreateUser;
    services.graph.setAccessToken = mockSetAccessToken;

    render(
      <Harness
        store={store}
        persistor={persistor}
        services={services}
        extraProps={{ routerProps: { initialEntries: ["/login"] } }}
      >
        <Switch>
          <Route name="dash" path="/dashboard" component={Dashboard} />
          <Route path="/login" component={LoginRegister} />
        </Switch>
      </Harness>
    );
    // act(() => {
    //   render(
    //     <Harness store={store} persistor={persistor} services={services}>
    //       <LoginRegister />
    //     </Harness>
    //   );
    // });

    const switchButton = await screen.findByTestId(
      "login-register-switch-button"
    );

    expect(switchButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(switchButton);
    });

    const form = await screen.findByTestId("login-register-form");
    const emailTextBox = await screen.findByTestId("email-textbox");
    const passwordTextBox = await screen.findByTestId("password-textbox");

    expect(form).toBeInTheDocument();
    expect(emailTextBox).toBeInTheDocument();
    expect(passwordTextBox).toBeInTheDocument();

    await act(async () => {
      // emailTextBox.simulate
      fireEvent.change(emailTextBox, { target: { value: "foo@register.com" } });
      fireEvent.change(passwordTextBox, { target: { value: "password" } });
      fireEvent.submit(form);
    });

    expect(mockCreateUser).toHaveBeenCalled();
    expect(mockSetAccessToken).toHaveBeenCalled();
    persistor.purge();
    // cleanup();
  });
});
