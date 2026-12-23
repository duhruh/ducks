import { yellow } from "@mui/material/colors";
import { createTheme, type Theme } from "@mui/material/styles";

const configureTheme = (): Theme => {
  return createTheme({
    palette: {
      warning: {
        main: yellow[500],
        light: yellow[300],
        dark: yellow[700],
      },
    },
  });
};

export default configureTheme;
