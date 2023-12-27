import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { ConnectedRouter } from "connected-react-router";
import  {ReactNode, StrictMode } from "react";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { History } from "history";
import { BrowserRouter } from "react-router-dom";
// import ServiceProvider from "../providers/ServiceProvider";


interface RouterProps {
    testing: boolean
    router: ReactNode
    routerProps: object
    children: ReactNode
    history: History
}
interface BootstrapProps extends RouterProps {
    store: object
    loading:  object
    persistor: object
    services: object
    theme: object
    children: ReactNode
  }


const Router = (props: RouterProps) => {
  if (props.testing) {
    let Rou = props.router;
    return <Rou {...props.routerProps}>{props.children}</Rou>;
  }
  return (
    <BrowserRouter>{props.children}</BrowserRouter>
  );
};


const Bootstrap = (props: BootstrapProps) => {
  return (
    <Provider store={props.store}>
      <PersistGate loading={props.loading} persistor={props.persistor}>
        {/* <ServiceProvider services={props.services}> */}
          <Router {...props}>
            <StrictMode>
              <ThemeProvider theme={props.theme}>
                <CssBaseline />
                {props.children}
              </ThemeProvider>
            </StrictMode>
          </Router>
        {/* </ServiceProvider> */}
      </PersistGate>
    </Provider>
  );
};

export default Bootstrap;
