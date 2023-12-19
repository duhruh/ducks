import { connectRouter } from "connected-react-router";
import { combineReducers } from "@reduxjs/toolkit";
// import auth from "./auth";
// import dashboard from "./dashboard";
// import ducks from "./ducks";
// import graph from "./graph";
// import plugins from "./plugins";
// import search from "./search";
// import settings from "./settings";
// import soundboard from "./soundboard";
// import window from "./window";

const createRootReducer = (history: any) =>
  combineReducers({
    router: connectRouter(history),
    // window,
    // dashboard,
    // settings,
    // ducks,
    // plugins,
    // graph,
    // auth,
    // search,
    // soundboard,
  });

export default createRootReducer;
