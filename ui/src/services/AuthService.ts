// import SwaggerClient from "swagger-client";

class AuthService {

  swagger: string;
  client: SwaggerClient;
  
  constructor(swagger, token) {
    this.client = null;
    this.swagger = swagger;
  }

  getClient = async () => {
    if (this.client !== null) {
      return this.client;
    }
    // this.client = await new SwaggerClient(this.swagger);

    return this.client;
  };

  createUser = async (request) => {
    const client = await this.getClient();

    return client.apis.Auth.Auth_CreateUser({ body: request });
  };
  loginUser = async (request) => {
    const client = await this.getClient();

    return client.apis.Auth.Auth_LoginUser({ body: request });
  };
}

export default AuthService;
