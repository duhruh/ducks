// import SwaggerClient from "swagger-client";

class GraphService {
  constructor(swagger, authToken) {
    // console.log(swagger);
    this.client = null;
    this.swagger = swagger;
    this.token = authToken;
  }

  getClient = async () => {
    if (this.client !== null) {
      return this.client;
    }
    // this.client = await new SwaggerClient(this.swagger);

    return this.client;
  };

  setAccessToken = (token) => {
    this.token = token;
  };

  authInterceptor = (req) => {
    // console.log(this.token);
    req.headers.Authorization = this.token;
    return req;
  };

  createGraph = async (body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;
    // console.log(this.token);

    return client.apis.Graph.Graph_CreateGraph(
      { body },
      { requestInterceptor }
    );
  };
  readGraph = async (body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_ReadGraph({ body }, { requestInterceptor });
  };
  updateGraph = async (params, body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_UpdateGraph(
      { body, ...params },
      { requestInterceptor }
    );
  };
  deleteGraph = async (params, body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_DeleteGraph(
      { body, ...params },
      { requestInterceptor }
    );
  };
  listGraph = async (body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_ListGraphs({ body }, { requestInterceptor });
  };
  favoriteGraph = async (body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_FavoriteGraph(
      { body },
      { requestInterceptor }
    );
  };
  listFavoriteGraphs = async (body) => {
    const client = await this.getClient();
    const requestInterceptor = this.authInterceptor;

    return client.apis.Graph.Graph_ListFavoriteGraphs(
      { body },
      { requestInterceptor }
    );
  };
}

export default GraphService;
