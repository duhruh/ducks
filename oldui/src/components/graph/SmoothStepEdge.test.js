import { render } from "@testing-library/react";
import SmoothStepEdge from "./SmoothStepEdge";

describe("SmoothStepEdge", () => {
  test("render", () => {
    const { container } = render(
      <svg>
        <SmoothStepEdge sourceX={0} sourceY={0} targetX={1} targetY={1} />
      </svg>
    );

    expect(container).toBeInTheDocument();
  });
});
