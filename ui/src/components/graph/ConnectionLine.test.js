import { ThemeProvider } from "@mui/material/styles";
import { render } from "@testing-library/react";
import configureTheme from "../../theme";
import ConnectionLine from "./ConnectionLine";
const theme = configureTheme();
describe("ConnectionLine", () => {
  test("renders", () => {
    const { getByTestId } = render(
      <ThemeProvider theme={theme}>
        <svg data-testid="line">
          <ConnectionLine />
        </svg>
      </ThemeProvider>
    );
    expect(getByTestId("line")).toBeInTheDocument();
  });
});
