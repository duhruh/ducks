import Box from "@mui/material/Box";
import { styled } from "@mui/material/styles";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes } from "react-router-dom";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import { selectAuth, selectDucks } from "../store/hooks";
import { DECK_COLORS } from "../theme";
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
  backgroundColor: DECK_COLORS.shell,
  overflow: "hidden",
});

const Root = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);

  return (
    <StyledRoot>
      <TopBar />
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          flexGrow: 1,
          minHeight: 0,
          backgroundColor: DECK_COLORS.shell,
        }}
      >
        {auth.isLoggedIn && (
          <Box
            sx={{
              width: "68px",
              flexShrink: 0,
              backgroundColor: DECK_COLORS.shell,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <SideBar isRunning={ducks.isRunning} isDemo={auth.isDemo} />
          </Box>
        )}
        <Box
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            backgroundColor: DECK_COLORS.canvas,
            borderTopLeftRadius: auth.isLoggedIn ? "16px" : 0,
            borderTop: auth.isLoggedIn
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            borderLeft: auth.isLoggedIn
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              flexGrow: 1,
              minHeight: 0,
              overflow: "auto",
            }}
          >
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
      </Box>
    </StyledRoot>
  );
};

export default Root;
