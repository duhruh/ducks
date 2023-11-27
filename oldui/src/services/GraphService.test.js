import GraphService from "./GraphService";

jest.mock("swagger-client");

describe("GraphService", () => {
  test("getClient", async () => {
    const g = new GraphService("someurl", "sometoken");
    const cli = g.getClient();
    expect(cli).toBeInstanceOf(Promise);

    const c = g.getClient();

    expect(cli).toStrictEqual(c);
  });

  test("setAccessToken", async () => {
    const g = new GraphService("someurl", "sometoken");
    g.setAccessToken("someothertoken");

    expect(g.token).toBe("someothertoken");
  });

  test("authInterceptor", () => {
    const g = new GraphService("someurl", "sometoken");

    let req = g.authInterceptor({ headers: {} });

    expect(req.headers.Authorization).toBe("sometoken");
  });

  test("createGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_CreateGraph = jest.fn();
    c.apis = { Graph: { Graph_CreateGraph: mockGraph_CreateGraph } };

    await g.createGraph({});

    expect(mockGraph_CreateGraph).toHaveBeenCalled();
  });
  test("readGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_ReadGraph = jest.fn();
    c.apis = { Graph: { Graph_ReadGraph: mockGraph_ReadGraph } };

    await g.readGraph({});

    expect(mockGraph_ReadGraph).toHaveBeenCalled();
  });
  test("updateGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_UpdateGraph = jest.fn();
    c.apis = { Graph: { Graph_UpdateGraph: mockGraph_UpdateGraph } };

    await g.updateGraph({});

    expect(mockGraph_UpdateGraph).toHaveBeenCalled();
  });
  test("deleteGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_DeleteGraph = jest.fn();
    c.apis = { Graph: { Graph_DeleteGraph: mockGraph_DeleteGraph } };

    await g.deleteGraph({});

    expect(mockGraph_DeleteGraph).toHaveBeenCalled();
  });
  test("listGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_ListGraphs = jest.fn();
    c.apis = { Graph: { Graph_ListGraphs: mockGraph_ListGraphs } };

    await g.listGraph({});

    expect(mockGraph_ListGraphs).toHaveBeenCalled();
  });
  test("favoriteGraph", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_FavoriteGraph = jest.fn();
    c.apis = { Graph: { Graph_FavoriteGraph: mockGraph_FavoriteGraph } };

    await g.favoriteGraph({});

    expect(mockGraph_FavoriteGraph).toHaveBeenCalled();
  });
  test("listFavoriteGraphs", async () => {
    const g = new GraphService("someurl", "sometoken");
    const c = await g.getClient();
    const mockGraph_ListFavoriteGraphs = jest.fn();
    c.apis = {
      Graph: { Graph_ListFavoriteGraphs: mockGraph_ListFavoriteGraphs },
    };

    await g.listFavoriteGraphs({});

    expect(mockGraph_ListFavoriteGraphs).toHaveBeenCalled();
  });
});
