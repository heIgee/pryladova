import {
  AUTH_LOGIN_ROUTE,
  AUTH_LOGOUT_ROUTE,
  AUTH_SESSION_ROUTE,
  parseAuthSessionResponse,
} from "@pryladova/shared";
import { ApiUnavailableError, apiFetch } from "./api-fetch.js";

const TRANSIENT_STATUSES = new Set([502, 504]);

export const checkSession = async (): Promise<boolean> => {
  const response = await apiFetch(AUTH_SESSION_ROUTE);
  if (TRANSIENT_STATUSES.has(response.status)) {
    throw new ApiUnavailableError();
  }
  if (!response.ok) {
    return false;
  }

  const json: unknown = await response.json();
  return parseAuthSessionResponse(json).authenticated;
};

export const login = async (password: string): Promise<void> => {
  const response = await apiFetch(AUTH_LOGIN_ROUTE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });

  if (response.status === 401) {
    throw new Error("Wrong password");
  }

  if (TRANSIENT_STATUSES.has(response.status)) {
    throw new ApiUnavailableError();
  }

  if (!response.ok) {
    throw new Error(`Login failed (${response.status})`);
  }
};

export const logout = async (): Promise<void> => {
  const response = await apiFetch(AUTH_LOGOUT_ROUTE, { method: "POST" });

  if (TRANSIENT_STATUSES.has(response.status)) {
    throw new ApiUnavailableError();
  }

  if (!response.ok) {
    throw new Error(`Sign out failed (${response.status})`);
  }
};
