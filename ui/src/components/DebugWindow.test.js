import { fireEvent, render } from "@testing-library/react";
import DebugWindow from "./DebugWindow";

describe("DebugWindow", () => {
  test("renders", () => {
    const windowService = {
      getPosition: jest.fn(),
    };
    const { container } = render(<DebugWindow windowService={windowService} />);

    expect(container).toBeInTheDocument();
  });

  test("displays the position", () => {
    const windowService = {
      getPosition: jest.fn(),
    };
    const { getByTestId } = render(
      <DebugWindow windowService={windowService} />
    );

    const button = getByTestId("get-position-button");
    expect(button).toBeInTheDocument();

    windowService.getPosition.mockReturnValue([1, 1]);
    fireEvent.click(button);

    expect(windowService.getPosition).toHaveBeenCalled();

    expect(getByTestId("window-position-x")).toHaveTextContent("X: 1");
    expect(getByTestId("window-position-y")).toHaveTextContent("Y: 1");
  });
});
