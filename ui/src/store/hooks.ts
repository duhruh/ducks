import {
  useDispatch,
  useSelector,
  type TypedUseSelectorHook,
} from "react-redux";
import type { AppDispatch, RootState } from "./types";

export const useAppDispatch = (): AppDispatch => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

export const selectAuth = (state: RootState) => state.auth;
export const selectWindow = (state: RootState) => state.window;
export const selectDucks = (state: RootState) => state.ducks;
export const selectDashboard = (state: RootState) => state.dashboard;
export const selectGraph = (state: RootState) => state.graph;
export const selectMidi = (state: RootState) => state.midi;
export const selectMixer = (state: RootState) => state.mixer;
export const selectPlugins = (state: RootState) => state.plugins;
export const selectSettings = (state: RootState) => state.settings;
export const selectSearch = (state: RootState) => state.search;
export const selectSoundboard = (state: RootState) => state.soundboard;
