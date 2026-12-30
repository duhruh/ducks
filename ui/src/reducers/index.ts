import { combineReducers } from "@reduxjs/toolkit";
import auth from "./auth";
import dashboard from "./dashboard";
import ducks from "./ducks";
import graph from "./graph";
import midi from "./midi";
import mixer from "./mixer";
import plugins from "./plugins";
import search from "./search";
import settings from "./settings";
import soundboard from "./soundboard";
import windowReducer from "./window";

export const rootReducer = combineReducers({
  window: windowReducer,
  dashboard,
  settings,
  ducks,
  plugins,
  graph,
  midi,
  mixer,
  auth,
  search,
  soundboard,
});

export type RootReducerState = ReturnType<typeof rootReducer>;

export default rootReducer;
