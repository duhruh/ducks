import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

// import { WINDOW_RESTORE, WINDOW_MAXIMIZE } from "../actions";

export const windowMaximize = createAsyncThunk(
  "window/maximizeStatus",
  async (_, thunkAPI) => {
    return await thunkAPI.extra.services.window.maximizeWindow();
  }
);

export const lowerWindow = createAsyncThunk(
  "window/lowerStatus",
  async (_, thunkAPI) => {
    thunkAPI.extra.services.window.lowerWindow();
  }
);
export const closeWindow = createAsyncThunk(
  "window/closeStatus",
  async (_, thunkAPI) => {
    thunkAPI.extra.services.window.closeWindow();
  }
);

interface WindowState {
  isMaximized: boolean;
}
const defaultState: WindowState = {
  isMaximized: false,
};

const windowSlice = createSlice({
  name: "window",
  initialState: defaultState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(windowMaximize.fulfilled, (state, action) => {
      state.isMaximized = action.payload.state === 'maximized';
    });
  },
});


export default windowSlice.reducer;
// const defaultState = {
//   isMaximized: false,
// };
// const window = (state = defaultState, action) => {
//   switch (action.type) {
//     case WINDOW_RESTORE:
//       return {
//         ...state,
//         isMaximized: false,
//       };
//     case WINDOW_MAXIMIZE:
//       return {
//         ...state,
//         isMaximized: true,
//       };
//     default:
//       return state;
//   }
// };

// export default window;
