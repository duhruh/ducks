import ReactDOM from "react-dom/client";
import Bootstrap from "./containers/Bootstrap";
import Root from "./containers/Root";
import "./index.css";
import { persistor, store } from "./store";
import configureTheme from "./theme";

const theme = configureTheme();

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

root.render(
  <Bootstrap store={store} loading={null} persistor={persistor} theme={theme}>
    <Root />
  </Bootstrap>
);
