import { render, screen } from "@testing-library/react";
import jwt from "jsonwebtoken";
import { act } from "react-dom/test-utils";
import { Route, Switch } from "react-router";
import AuthService from "../services/AuthService";
import configureStore from "../store";
import { Harness } from "../testing";
import AuthRoute from "./AuthRoute";

const UnAuthenticated = () => {
  return <div data-testid="unauth">UnAuthenticated</div>;
};
const Authenticated = () => {
  return <div data-testid="auth">Authenticated</div>;
};

const mockLoginUser = jest.fn();
const mockCreateUser = jest.fn();
// // jest.mock("../services/AuthService");
jest.mock("../services/AuthService", () => {
  return jest.fn().mockImplementation(() => {
    return {
      loginUser: mockLoginUser,
      createUser: mockCreateUser,
      getClient: jest.fn(),
    };
  });
});
beforeEach(() => {
  // console.log(AuthService);
  AuthService.mockClear();
  // jest.spyOn(AuthService.prototype, "loginUser").mockImplementation(() => {
  //   return "hello";
  // });
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("AuthRoute", () => {
  test("renders authenticated route", async () => {
    // jest.spyOn(AuthService, "loginUser").mockImplementation(() => {
    //   return Promise.resolve("what");
    // });
    // AuthService.loginUser.mockResolvedValue(Promise.resolve("something"));
    const { store, persistor } = configureStore({
      auth: {
        token: jwt.sign({ user: "1" }, "secret", { expiresIn: "1m" }),
        isLoggedIn: true,
        user: {
          id: "someid",
        },
      },
    });
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/hi"] } }}
        >
          <Switch>
            <Route name="login" path="/login" component={UnAuthenticated} />
            <AuthRoute path="/hi" component={Authenticated} />
          </Switch>
        </Harness>
      );
    });

    expect(await screen.findByTestId("auth")).toHaveTextContent(
      "Authenticated"
    );
    expect(mockLoginUser).not.toHaveBeenCalled();
  });

  test("render unauthenticated route", async () => {
    const { store, persistor } = configureStore({});
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/hi"] } }}
        >
          <Switch>
            <Route name="login" path="/login" component={UnAuthenticated} />
            <AuthRoute path="/hi" component={Authenticated} />
          </Switch>
        </Harness>
      );
    });

    expect(await screen.findByTestId("unauth")).toHaveTextContent(
      "UnAuthenticated"
    );
    expect(mockLoginUser).not.toHaveBeenCalled();
  });

  test("logs out if token expires", async () => {
    const { store, persistor } = configureStore({
      auth: {
        token: jwt.sign(
          { user: "1", exp: Math.floor(Date.now() / 1000) },
          "secret"
        ),
        isLoggedIn: true,
        user: {
          id: "someid",
        },
      },
    });
    act(() => {
      render(
        <Harness
          store={store}
          persistor={persistor}
          extraProps={{ routerProps: { initialEntries: ["/hi"] } }}
        >
          <Switch>
            <Route name="login" path="/login" component={UnAuthenticated} />
            <AuthRoute path="/hi" component={Authenticated} />
          </Switch>
        </Harness>
      );
    });

    expect(await screen.findByTestId("unauth")).toHaveTextContent(
      "UnAuthenticated"
    );
    expect(store.getState().auth.isLoggedIn).toBeFalsy();
  });
});
