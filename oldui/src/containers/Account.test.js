import { render, screen } from "@testing-library/react";
import jwt from "jsonwebtoken";
import { act } from "react-dom/test-utils";
import configureStore from "../store";
import { Harness } from "../testing";
import Account from "./Account";

describe("Account", () => {
  test("renders", async () => {
    const { store, persistor } = configureStore({
      auth: {
        token: jwt.sign({ username: "foo", email: "foo@bar.com" }, "secret", {
          expiresIn: "1m",
        }),
      },
    });
    act(() => {
      render(
        <Harness store={store} persistor={persistor}>
          <Account />
        </Harness>
      );
    });

    const page = await screen.findByTestId("account-settings-page");
    const expires = await screen.findByTestId("expires-in");
    const expected = expires.querySelector("input").value;
    expect(page).toBeInTheDocument();
    setTimeout(() => {
      expect(expires.querySelector("input")).not.toHaveValue(expected);
    }, 2000);
    persistor.purge();
  });
});
