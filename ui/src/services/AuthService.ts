import type {
  HotkeyMapping,
  MidiMapping,
  MixerBusConfig,
  MixerStripConfig,
  UserInfo,
} from "../types/models";

export interface CloudWorkspacePreferences {
  mixer?: {
    enabled?: boolean;
    strips?: MixerStripConfig[];
    buses?: MixerBusConfig[];
    spectrumTapSource?: string;
  };
  midi?: {
    enabled?: boolean;
    advancedMode?: boolean;
    mappings?: Record<string, MidiMapping>;
    hotkeys?: Record<string, HotkeyMapping>;
  };
  settings?: {
    autoStartEngine?: boolean;
    launchAtStartup?: boolean;
    startMinimized?: boolean;
  };
}

export interface UserPreferencesResponse {
  preferences: CloudWorkspacePreferences | null;
  updatedAt: string;
}

export interface AuthUserPayload {
  user: {
    uuid?: string;
    email?: string;
    username?: string;
    password?: string;
    photoUrl?: string;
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

export class AuthApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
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

  private async request<T>(
    path: string,
    init: RequestInit = {},
    includeAuth = true
  ): Promise<T> {
    if (!this.baseUrl) {
      throw new Error("Auth service endpoint is not configured");
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (includeAuth && this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new AuthApiError(
        res.status,
        `Auth API ${res.status}: ${text || res.statusText}`
      );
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

  updateUser = async (
    uuid: string,
    payload: AuthUserPayload
  ): Promise<UserResponse> => {
    return this.request<UserResponse>(`/v1/user/${encodeURIComponent(uuid)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  };

  deleteUser = async (): Promise<UserResponse> => {
    return this.request<UserResponse>("/v1/user", {
      method: "DELETE",
    });
  };

  sendVerificationEmail = async (): Promise<void> => {
    await this.request<{ status: string }>("/v1/auth/send-verification-email", {
      method: "POST",
      body: JSON.stringify({}),
    });
  };

  sendPasswordResetEmail = async (email: string): Promise<void> => {
    await this.request<{ status: string }>(
      "/v1/auth/send-password-reset",
      {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      },
      false
    );
  };

  getUserPreferences = async (): Promise<UserPreferencesResponse> => {
    return this.request<UserPreferencesResponse>("/v1/user/preferences", {
      method: "GET",
    });
  };

  saveUserPreferences = async (
    preferences: CloudWorkspacePreferences
  ): Promise<{ status: string; updatedAt: string }> => {
    return this.request<{ status: string; updatedAt: string }>(
      "/v1/user/preferences",
      {
        method: "PUT",
        body: JSON.stringify({ preferences }),
      }
    );
  };
}

export default AuthService;
