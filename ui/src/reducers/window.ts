import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { ThunkExtra } from "../store/types";

export const windowMaximize = createAsyncThunk<
  { state: "maximized" | "restored" },
  void,
  { extra: ThunkExtra }
>("window/maximize", async (_, thunkAPI) => {
  return thunkAPI.extra.services.window.maximizeWindow();
});

export const lowerWindow = createAsyncThunk<void, void, { extra: ThunkExtra }>(
  "window/lower",
  async (_, thunkAPI) => {
    thunkAPI.extra.services.window.lowerWindow();
  }
);

export const closeWindow = createAsyncThunk<void, void, { extra: ThunkExtra }>(
  "window/close",
  async (_, thunkAPI) => {
    thunkAPI.extra.services.window.closeWindow();
  }
);

export interface WindowState {
  isMaximized: boolean;
}

const initialState: WindowState = {
  isMaximized: false,
};

const windowSlice = createSlice({
  name: "window",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(windowMaximize.fulfilled, (state, action) => {
      state.isMaximized = action.payload.state === "maximized";
    });
  },
});

export default windowSlice.reducer;
