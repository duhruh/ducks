import Box from "@mui/material/Box";
import { styled, useTheme } from "@mui/material/styles";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes } from "react-router-dom";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import { selectAuth, selectDucks } from "../store/hooks";
import Account from "./Account";
import AuthRoute from "./AuthRoute";
import Dashboard from "./Dashboard";
import GraphEditor from "./GraphEditor";
import LoginRegister from "./LoginRegister";
import Search from "./Search";
import Settings from "./Settings";
import Soundboard from "./Soundboard";

const StyledRoot = styled(Box)({
  height: "100%",
  display: "flex",
  flexDirection: "column",
});

const Root = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const theme = useTheme();

  return (
    <StyledRoot>
      <TopBar />
      <Box sx={{ display: "flex", flexDirection: "row", flexGrow: 1, minHeight: 0 }}>
        {auth.isLoggedIn && (
          <Box sx={{ backgroundColor: theme.palette.primary.main }}>
            <SideBar isRunning={ducks.isRunning} />
          </Box>
        )}
        <Box sx={{ flexGrow: 1, minWidth: 0, overflow: "auto" }}>
          <Routes>
            <Route path="/" element={<Navigate replace to="/dashboard" />} />
            <Route
              path="/dashboard"
              element={
                <AuthRoute>
                  <Dashboard />
                </AuthRoute>
              }
            />
            <Route
              path="/graph"
              element={
                <AuthRoute>
                  <GraphEditor />
                </AuthRoute>
              }
            />
            <Route
              path="/soundboard"
              element={
                <AuthRoute>
                  <Soundboard />
                </AuthRoute>
              }
            />
            <Route
              path="/search"
              element={
                <AuthRoute>
                  <Search />
                </AuthRoute>
              }
            />
            <Route
              path="/settings/*"
              element={
                <AuthRoute>
                  <Settings />
                </AuthRoute>
              }
            />
            <Route
              path="/account"
              element={
                <AuthRoute>
                  <Account />
                </AuthRoute>
              }
            />
            <Route path="/login" element={<LoginRegister />} />
            <Route path="*" element={<Navigate replace to="/dashboard" />} />
          </Routes>
        </Box>
      </Box>
    </StyledRoot>
  );
};

export default Root;
