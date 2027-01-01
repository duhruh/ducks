import { ThemeProvider } from "@mui/material/styles";
import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import authReducer from "../reducers/auth";
import dashboardReducer from "../reducers/dashboard";
import graphReducer from "../reducers/graph";
import searchReducer from "../reducers/search";
import type { ThunkExtra } from "../store/types";
import configureTheme from "../theme";
import type { OwnedGraph } from "../types/models";
import Search from "./Search";

function makeGraph(overrides: Partial<OwnedGraph>): OwnedGraph {
  return {
    uuid: overrides.uuid ?? "g-1",
    name: overrides.name ?? "Alpha Chain",
    owner: overrides.owner ?? "owner-1",
    ownerUsername: overrides.ownerUsername ?? "alice",
    published: true,
    favoriteCount: overrides.favoriteCount ?? 0,
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00Z",
    graph: overrides.graph ?? {
      id: overrides.name ?? "alpha",
      nodes: [],
      connections: [],
    },
    ...overrides,
  };
}

function renderSearch(initialGraphs: OwnedGraph[], initialEntry = "/search") {
  const listGraphs = vi.fn().mockImplementation(async ({ page = 0 }) => ({
    graphs: page === 0 ? initialGraphs : [makeGraph({ uuid: "g-page2", name: "Page 2 Chain" })],
  }));
  const listFavoriteGraphs = vi.fn().mockResolvedValue({ graphs: [] });

  const extra = {
    services: {
      graph: {
        listGraphs,
        listFavoriteGraphs,
      },
    },
  } as unknown as ThunkExtra;

  const rootReducer = combineReducers({
    auth: authReducer,
    dashboard: dashboardReducer,
    graph: graphReducer,
    search: searchReducer,
  });

  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      auth: {
        isLoggedIn: true,
        isOffline: false,
        isDemo: false,
        isUpdating: false,
        token: "tok",
        email: "alice@example.com",
        emailVerified: true,
        authProvider: "firebase" as const,
        user: { uuid: "owner-1", username: "alice", role: "member" },
        error: null,
      },
      search: {
        graphs: initialGraphs,
        favoriteUuids: [],
        isLoading: false,
        isLoadingMore: false,
        page: 0,
        hasMore: false,
        error: null,
      },
    },
    middleware: (getDefault) =>
      getDefault({ thunk: { extraArgument: extra } }) as unknown as ReturnType<typeof getDefault>,
  });

  const view = render(
    <Provider store={store}>
      <ThemeProvider theme={configureTheme()}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Search />
        </MemoryRouter>
      </ThemeProvider>
    </Provider>
  );

  return { ...view, store, listGraphs };
}

describe("Search (Discover)", () => {
  it("supports creator profile banner filtering and clearing", async () => {
    const graphs = [
      makeGraph({ uuid: "g-1", name: "Alice Vocal", owner: "o1", ownerUsername: "alice", favoriteCount: 5 }),
      makeGraph({ uuid: "g-2", name: "Bob Bass", owner: "o2", ownerUsername: "bob", favoriteCount: 2 }),
    ];
    renderSearch(graphs);

    await screen.findByText("Alice Vocal");
    expect(screen.getByText("Bob Bass")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("graph-author-button-g-1"));

    expect(screen.getByTestId("discover-creator-banner")).toHaveTextContent("alice");
    expect(screen.getByTestId("discover-creator-banner")).toHaveTextContent("1 published chain");
    expect(screen.getByText("Alice Vocal")).toBeInTheDocument();
    expect(screen.queryByText("Bob Bass")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("discover-clear-creator"));
    expect(screen.queryByTestId("discover-creator-banner")).not.toBeInTheDocument();
    expect(screen.getByText("Bob Bass")).toBeInTheDocument();
  });

  it("initializes creator filter from ?creator= query param", async () => {
    const graphs = [
      makeGraph({ uuid: "g-1", name: "Alice Vocal", owner: "o1", ownerUsername: "alice" }),
      makeGraph({ uuid: "g-2", name: "Bob Bass", owner: "o2", ownerUsername: "bob" }),
    ];
    renderSearch(graphs, "/search?creator=bob");

    await screen.findByTestId("discover-creator-banner");
    expect(screen.getByText("Bob Bass")).toBeInTheDocument();
    expect(screen.queryByText("Alice Vocal")).not.toBeInTheDocument();
  });

  it("sorts chains by most favorited and name", async () => {
    const graphs = [
      makeGraph({ uuid: "g-1", name: "Zeta", favoriteCount: 1, createdAt: "2026-02-01T00:00:00Z" }),
      makeGraph({ uuid: "g-2", name: "Alpha", favoriteCount: 10, createdAt: "2026-01-01T00:00:00Z" }),
    ];
    renderSearch(graphs);

    await screen.findByText("Zeta");
    const listBefore = screen.getByTestId("graph-list");
    expect(listBefore.textContent!.indexOf("Zeta")).toBeLessThan(
      listBefore.textContent!.indexOf("Alpha")
    );

    const sortInput = screen.getByTestId("discover-sort-select");
    fireEvent.change(sortInput, { target: { value: "favorites" } });
    await waitFor(() => {
      const text = screen.getByTestId("graph-list").textContent!;
      expect(text.indexOf("Alpha")).toBeLessThan(text.indexOf("Zeta"));
    });

    fireEvent.change(sortInput, { target: { value: "name" } });
    await waitFor(() => {
      const text = screen.getByTestId("graph-list").textContent!;
      expect(text.indexOf("Alpha")).toBeLessThan(text.indexOf("Zeta"));
    });
  });

  it("paginates with Load More Chains when a full page is returned", async () => {
    const fullPage = Array.from({ length: 100 }, (_, idx) =>
      makeGraph({ uuid: `g-${idx}`, name: `Chain ${idx}` })
    );
    const { listGraphs } = renderSearch(fullPage);

    const loadMoreBtn = await screen.findByTestId("discover-load-more");
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(listGraphs).toHaveBeenCalledWith({ page: 1 });
    });
    expect(await screen.findByText("Page 2 Chain")).toBeInTheDocument();
  });

  it("copies share link when share button is clicked", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    renderSearch([makeGraph({ uuid: "share-me-1", name: "Studio Vox" })]);
    await screen.findByText("Studio Vox");

    fireEvent.click(screen.getByTestId("share-graph-share-me-1"));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "https://duhruh.me/ducks/chain.html?id=share-me-1"
      );
    });
    expect(
      await screen.findByText(/Share link copied for "Studio Vox"/i)
    ).toBeInTheDocument();
  });

  it("copies creator profile link from the creator banner", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    renderSearch([
      makeGraph({ uuid: "g-1", name: "Alice Vocal", owner: "owner-abc", ownerUsername: "alice" }),
    ]);
    await screen.findByText("Alice Vocal");

    fireEvent.click(screen.getByTestId("graph-author-button-g-1"));
    fireEvent.click(await screen.findByTestId("discover-copy-creator-link"));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "https://duhruh.me/ducks/creator.html?id=owner-abc"
      );
    });
    expect(
      await screen.findByText(/Creator profile link copied for "alice"/i)
    ).toBeInTheDocument();
  });
});
