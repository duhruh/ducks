import SwaggerClient from "swagger-client";
import AuthService from "./AuthService";

jest.mock("swagger-client");
beforeEach(() => {
  SwaggerClient.mockClear();
});
describe("AuthService", () => {
  test("getClient", async () => {
    const s = new AuthService("test");
    expect(await s.getClient()).toBeInstanceOf(SwaggerClient);
  });
  test("createUser", async () => {
    const s = new AuthService("test");
    await s.getClient();

    // console.log(SwaggerClient.mock.instances);
    const instance = SwaggerClient.mock.instances[0];
    const authFunction = jest.fn();
    authFunction.mockReturnValue(Promise.resolve({ user: "id" }));
    instance.apis = { Auth: { Auth_CreateUser: authFunction } };
    await s.createUser();
    expect(authFunction).toBeCalled();
  });

  test("loginUser", async () => {
    const s = new AuthService("test");
    await s.getClient();

    // console.log(SwaggerClient.mock.instances);
    const instance = SwaggerClient.mock.instances[0];
    const authFunction = jest.fn();
    authFunction.mockReturnValue(Promise.resolve({ user: "id" }));
    instance.apis = { Auth: { Auth_LoginUser: authFunction } };
    await s.loginUser();
    expect(authFunction).toBeCalled();
  });
});
