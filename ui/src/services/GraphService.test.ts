import { describe, expect, it, vi } from "vitest";
import GraphService from "./GraphService";

describe("GraphService", () => {
  it("lists graphs with query params and bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ graphs: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const graphService = new GraphService("http://localhost:8080", "tok");
    const res = await graphService.listGraphs({ page: 2, ownerUuid: "owner-1" });

    expect(res.graphs).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/v1/graphs?pageFilter.page=2&ownerFilter.uuid=owner-1",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer tok" }),
      })
    );
  });

  it("updates and favorites graphs", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ graph: { uuid: "g1", name: "demo", graph: { id: "1", nodes: [], connections: [] } } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const graphService = new GraphService("http://localhost:8080", "tok");
    await graphService.favoriteGraph("g1");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/v1/graphs/g1/favorite",
      expect.objectContaining({ method: "POST" })
    );
  });
});
