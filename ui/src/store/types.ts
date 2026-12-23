import type { Services } from "../services/configureServices";
import type { RootReducerState } from "../reducers";
import type { store } from "./index";

export type RootState = RootReducerState;
export type AppDispatch = typeof store.dispatch;

export interface ThunkExtra {
  services: Services;
}
