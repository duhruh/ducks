import type { AudioGraphProto, OwnedGraph } from "../types/models";

export interface OwnedGraphResponse {
  graph: OwnedGraph;
}

export interface ListGraphsResponse {
  graphs: OwnedGraph[];
}

export interface ListGraphsParams {
  page?: number;
  ownerUuid?: string;
}

class GraphService {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl = "", authToken = "") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = authToken;
  }

  setEndpoint = (baseUrl: string): void => {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  };

  setAccessToken = (token: string): void => {
    this.token = token;
  };

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.baseUrl) {
      throw new Error("Graph service endpoint is not configured");
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Graph API ${res.status}: ${text || res.statusText}`);
    }
    return (await res.json()) as T;
  }

  createGraph = async (body: {
    graph: {
      graph: AudioGraphProto;
      name?: string;
      published?: boolean;
      description?: string;
      tags?: string[];
    };
  }): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>("/v1/graph", {
      method: "POST",
      body: JSON.stringify(body),
    });
  };

  readGraph = async (uuid: string): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>(`/v1/graph/${encodeURIComponent(uuid)}`, {
      method: "GET",
    });
  };

  readPublicGraph = async (uuid: string): Promise<OwnedGraphResponse> => {
    if (!this.baseUrl) {
      throw new Error("Graph service endpoint is not configured");
    }
    const res = await fetch(
      `${this.baseUrl}/v1/public/graphs/${encodeURIComponent(uuid)}`,
      { method: "GET" }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Public Graph API ${res.status}: ${text || res.statusText}`);
    }
    return (await res.json()) as OwnedGraphResponse;
  };

  updateGraph = async (
    uuid: string,
    body: { graph: Partial<OwnedGraph> }
  ): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>(`/v1/graph/${encodeURIComponent(uuid)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  };

  deleteGraph = async (uuid: string): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>(`/v1/graph/${encodeURIComponent(uuid)}`, {
      method: "DELETE",
    });
  };

  listGraphs = async (params: ListGraphsParams = {}): Promise<ListGraphsResponse> => {
    const query = new URLSearchParams();
    if (params.page !== undefined) {
      query.set("pageFilter.page", String(params.page));
    }
    if (params.ownerUuid) {
      query.set("ownerFilter.uuid", params.ownerUuid);
    }
    const qs = query.toString();
    return this.request<ListGraphsResponse>(`/v1/graphs${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  };

  favoriteGraph = async (uuid: string): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>(
      `/v1/graphs/${encodeURIComponent(uuid)}/favorite`,
      { method: "POST" }
    );
  };

  unfavoriteGraph = async (uuid: string): Promise<OwnedGraphResponse> => {
    return this.request<OwnedGraphResponse>(
      `/v1/graphs/${encodeURIComponent(uuid)}/favorite`,
      { method: "DELETE" }
    );
  };

  listFavoriteGraphs = async (): Promise<ListGraphsResponse> => {
    return this.request<ListGraphsResponse>("/v1/graphs/favorites", {
      method: "GET",
    });
  };
}

export default GraphService;
