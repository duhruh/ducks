import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux'
import type { RootState, AppDispatch } from './types'

// Use throughout your app instead of plain `useDispatch` and `useSelector`
type DispatchFunc = () => AppDispatch
export const useAppDispatch: DispatchFunc = useDispatch
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector

export const selectAuth = (state: RootState) => state.auth;
export const selectWindow = (state: RootState) => state.window;
export const selectDucks = (state: RootState) => state.ducks;
export const selectDashboard = (state: RootState) => state.dashboard;
export const selectGraph = (state: RootState) => state.graph;
export const selectPlugins = (state: RootState) => state.plugins;