import { act, fireEvent, render, screen } from "@testing-library/react";
import TopBar from "./TopBar";

describe("TopBar", () => {
  test("renders", async () => {
    const mockRegisterCallbacks = jest.fn();

    const service = {
      registerCallbacks: mockRegisterCallbacks,
    };

    render(<TopBar window={{ isMaximized: false }} windowService={service} />);

    expect(mockRegisterCallbacks).toHaveBeenCalled();
  });
  test("close button", async () => {
    const mockRegisterCallbacks = jest.fn();
    const mockCloseWindow = jest.fn();
    const service = {
      registerCallbacks: mockRegisterCallbacks,
      closeWindow: mockCloseWindow,
    };

    render(<TopBar window={{ isMaximized: false }} windowService={service} />);

    const closeButton = await screen.findByTestId("close-button");

    expect(closeButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(closeButton);
    });
    expect(mockRegisterCallbacks).toHaveBeenCalled();
    expect(mockCloseWindow).toHaveBeenCalled();
  });

  test("lower button", async () => {
    const mockRegisterCallbacks = jest.fn();
    const mockLowerWindow = jest.fn();
    const service = {
      registerCallbacks: mockRegisterCallbacks,
      lowerWindow: mockLowerWindow,
    };

    render(<TopBar window={{ isMaximized: false }} windowService={service} />);

    const closeButton = await screen.findByTestId("lower-button");

    expect(closeButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(closeButton);
    });
    expect(mockRegisterCallbacks).toHaveBeenCalled();
    expect(mockLowerWindow).toHaveBeenCalled();
  });

  test("max button", async () => {
    const mockRegisterCallbacks = jest.fn();
    const mockMaximizeWindow = jest.fn();
    const service = {
      registerCallbacks: mockRegisterCallbacks,
      maximizeWindow: mockMaximizeWindow,
    };

    render(<TopBar window={{ isMaximized: false }} windowService={service} />);

    const closeButton = await screen.findByTestId("min-max-button");

    expect(closeButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(closeButton);
    });
    expect(mockRegisterCallbacks).toHaveBeenCalled();
    expect(mockMaximizeWindow).toHaveBeenCalled();
  });

  test("min button", async () => {
    const mockRegisterCallbacks = jest.fn();
    const mockMaximizeWindow = jest.fn();
    const service = {
      registerCallbacks: mockRegisterCallbacks,
      maximizeWindow: mockMaximizeWindow,
    };

    render(<TopBar window={{ isMaximized: true }} windowService={service} />);

    const closeButton = await screen.findByTestId("min-max-button");

    expect(closeButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(closeButton);
    });
    expect(mockRegisterCallbacks).toHaveBeenCalled();
    expect(mockMaximizeWindow).toHaveBeenCalled();
  });
});
