import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider, type Theme } from "@mui/material/styles";
import type { Store } from "@reduxjs/toolkit";
import { StrictMode, type ComponentType, type ReactNode } from "react";
import { Provider } from "react-redux";
import { HashRouter } from "react-router-dom";
import type { Persistor } from "redux-persist";
import { PersistGate } from "redux-persist/integration/react";

export interface BootstrapProps {
  store: Store;
  persistor: Persistor;
  theme: Theme;
  loading?: ReactNode;
  testing?: boolean;
  router?: ComponentType<{ children: ReactNode; initialEntries?: string[] }>;
  routerProps?: { initialEntries?: string[] };
  children: ReactNode;
}

const RouterWrapper = ({
  testing,
  router: CustomRouter,
  routerProps,
  children,
}: Pick<BootstrapProps, "testing" | "router" | "routerProps" | "children">) => {
  if (testing && CustomRouter) {
    return <CustomRouter {...routerProps}>{children}</CustomRouter>;
  }
  return <HashRouter>{children}</HashRouter>;
};

const Bootstrap = ({
  store,
  persistor,
  theme,
  loading = null,
  testing,
  router,
  routerProps,
  children,
}: BootstrapProps) => {
  return (
    <Provider store={store}>
      <PersistGate loading={loading} persistor={persistor}>
        <RouterWrapper
          testing={testing}
          router={router}
          routerProps={routerProps}
        >
          <StrictMode>
            <ThemeProvider theme={theme}>
              <CssBaseline />
              {children}
            </ThemeProvider>
          </StrictMode>
        </RouterWrapper>
      </PersistGate>
    </Provider>
  );
};

export default Bootstrap;
