import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material";
import { useEffect } from "react";
import { shallowEqual, useSelector } from "react-redux";
import GraphList from "../components/GraphList";
import { logoutUser } from "../reducers/auth";
import { favoriteSearchGraph, listSearchGraphs } from "../reducers/search";
import { selectAuth, selectSearch, useAppDispatch } from "../store/hooks";

const Search = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const search = useSelector(selectSearch, shallowEqual);
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (auth.isOffline) {
      return;
    }
    void dispatch(listSearchGraphs(0));
  }, [auth.isOffline, dispatch]);

  if (auth.isOffline) {
    return (
      <Box sx={{ p: 3 }} data-testid="search-offline">
        <Alert
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => dispatch(logoutUser())}
            >
              Sign In
            </Button>
          }
        >
          Offline mode: sign in to browse and share graphs online.
        </Alert>
      </Box>
    );
  }

  if (search.isLoading) {
    return (
      <Box data-testid="loading" sx={{ display: "flex", alignItems: "center", gap: 2, p: 3 }}>
        <CircularProgress size={24} />
        <Typography>Loading...</Typography>
      </Box>
    );
  }

  if (search.error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">{search.error}</Alert>
      </Box>
    );
  }

  if (search.graphs.length === 0) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography>No graphs found.</Typography>
      </Box>
    );
  }

  return (
    <Box data-testid="graph-list" className="Search" sx={{ p: 2 }}>
      <GraphList
        graphs={search.graphs}
        onFavorite={(graph) => {
          if (graph.uuid) {
            void dispatch(favoriteSearchGraph(graph.uuid));
          }
        }}
      />
    </Box>
  );
};

export default Search;
