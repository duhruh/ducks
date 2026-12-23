import { describe, expect, it, vi } from "vitest";
import AuthService from "./AuthService";

describe("AuthService", () => {
  it("POSTs login credentials to /v1/auth", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: { token: "jwt-token" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const auth = new AuthService("http://localhost:8080/");
    const res = await auth.loginUser({ user: { email: "a@b.com", password: "pw" } });

    expect(res.accessToken.token).toBe("jwt-token");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/v1/auth",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("sends Bearer token on getUser", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ user: { uuid: "u1", email: "a@b.com" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const auth = new AuthService("http://localhost:8080", "my-token");
    await auth.getUser("u1");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/v1/user/u1",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer my-token" }),
      })
    );
  });
});
