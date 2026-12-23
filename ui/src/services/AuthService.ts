import type { UserInfo } from "../types/models";

export interface AuthUserPayload {
  user: {
    uuid?: string;
    email?: string;
    username?: string;
    password?: string;
  };
}

export interface LoginUserResponse {
  accessToken: {
    token: string;
  };
}

export interface UserResponse {
  user: UserInfo;
}

class AuthService {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl = "", token = "") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token;
  }

  setEndpoint = (baseUrl: string): void => {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  };

  setAccessToken = (token: string): void => {
    this.token = token;
  };

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.baseUrl) {
      throw new Error("Auth service endpoint is not configured");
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
      throw new Error(`Auth API ${res.status}: ${text || res.statusText}`);
    }
    return (await res.json()) as T;
  }

  createUser = async (payload: AuthUserPayload): Promise<UserResponse> => {
    return this.request<UserResponse>("/v1/user", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  };

  loginUser = async (payload: AuthUserPayload): Promise<LoginUserResponse> => {
    return this.request<LoginUserResponse>("/v1/auth", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  };

  getUser = async (uuid: string): Promise<UserResponse> => {
    return this.request<UserResponse>(`/v1/user/${encodeURIComponent(uuid)}`, {
      method: "GET",
    });
  };

  deleteUser = async (): Promise<UserResponse> => {
    return this.request<UserResponse>("/v1/user", {
      method: "DELETE",
    });
  };
}

export default AuthService;
