import { createTheme, type Theme } from "@mui/material/styles";

export const DECK_COLORS = {
  shell: "#102544",
  canvas: "#16325b",
  panel: "#1d3f73",
  panelHover: "#244c88",
  oled: "#071122",
  border: "rgba(147, 197, 253, 0.18)",
  borderStrong: "rgba(147, 197, 253, 0.3)",
  blue: "#2979ff",
  blueLight: "#60a5fa",
  blueDark: "#1d4ed8",
  yellow: "#ffd43b",
  yellowLight: "#ffea70",
  yellowDark: "#eab308",
  green: "#22c55e",
  ledGreen: "#00e639",
  ledLime: "#a3e635",
  ledOrange: "#ff7b00",
  red: "#f43f5e",
  ledRed: "#ff1744",
  textPrimary: "#f8fafc",
  textSecondary: "#b6cbe6",
} as const;

const configureTheme = (): Theme => {
  return createTheme({
    palette: {
      mode: "dark",
      primary: {
        main: DECK_COLORS.blue,
        light: DECK_COLORS.blueLight,
        dark: DECK_COLORS.blueDark,
        contrastText: "#ffffff",
      },
      secondary: {
        main: DECK_COLORS.yellow,
        light: DECK_COLORS.yellowLight,
        dark: DECK_COLORS.yellowDark,
        contrastText: DECK_COLORS.shell,
      },
      warning: {
        main: DECK_COLORS.yellow,
        light: DECK_COLORS.yellowLight,
        dark: DECK_COLORS.yellowDark,
        contrastText: DECK_COLORS.shell,
      },
      success: {
        main: DECK_COLORS.green,
        light: "#4ade80",
        dark: "#16a34a",
      },
      error: {
        main: DECK_COLORS.red,
        light: "#fb7185",
        dark: "#e11d48",
      },
      background: {
        default: DECK_COLORS.canvas,
        paper: DECK_COLORS.panel,
      },
      text: {
        primary: DECK_COLORS.textPrimary,
        secondary: DECK_COLORS.textSecondary,
        disabled: "rgba(148, 163, 184, 0.45)",
      },
      divider: DECK_COLORS.border,
    },
    shape: {
      borderRadius: 12,
    },
    typography: {
      fontFamily: [
        '"Plus Jakarta Sans"',
        '"Segoe UI"',
        "-apple-system",
        "BlinkMacSystemFont",
        "sans-serif",
      ].join(","),
      h1: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "-0.03em" },
      h2: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "-0.025em" },
      h3: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "-0.025em" },
      h4: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "-0.02em" },
      h5: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "-0.015em" },
      h6: { fontFamily: '"Space Grotesk", "Plus Jakarta Sans", sans-serif', fontWeight: 600, letterSpacing: "-0.01em" },
      button: {
        textTransform: "none",
        fontWeight: 600,
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: DECK_COLORS.shell,
            color: DECK_COLORS.textPrimary,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
            borderColor: DECK_COLORS.border,
          },
          outlined: {
            borderColor: DECK_COLORS.border,
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
            backgroundColor: DECK_COLORS.panel,
            border: `1px solid ${DECK_COLORS.border}`,
            borderRadius: 14,
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            textTransform: "none",
            fontWeight: 600,
          },
          containedPrimary: {
            boxShadow: "0 2px 10px rgba(41, 121, 255, 0.28)",
            "&:hover": {
              boxShadow: "0 4px 16px rgba(41, 121, 255, 0.42)",
            },
          },
          outlined: {
            borderColor: DECK_COLORS.borderStrong,
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            fontWeight: 500,
          },
          outlined: {
            borderColor: DECK_COLORS.borderStrong,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            backgroundColor: "rgba(16, 37, 68, 0.55)",
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor: DECK_COLORS.borderStrong,
            },
            "&:hover .MuiOutlinedInput-notchedOutline": {
              borderColor: "rgba(96, 165, 250, 0.45)",
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderColor: DECK_COLORS.blue,
            },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: "#0a1930",
            color: DECK_COLORS.textPrimary,
            border: `1px solid ${DECK_COLORS.borderStrong}`,
            borderRadius: 8,
            fontSize: "0.75rem",
            fontWeight: 500,
            boxShadow: "0 8px 24px rgba(4, 14, 30, 0.45)",
          },
          arrow: {
            color: "#0a1930",
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            border: `1px solid ${DECK_COLORS.border}`,
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            borderRadius: 99,
            backgroundColor: "rgba(148, 163, 184, 0.16)",
          },
        },
      },
      MuiSlider: {
        styleOverrides: {
          root: {
            color: DECK_COLORS.blue,
          },
        },
      },
    },
  });
};

export default configureTheme;
