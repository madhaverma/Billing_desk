import type { ApiErrorBody } from "../types";

const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "/api";
export const SESSION_EXPIRED_EVENT = "billing:session-expired";
export const PASSWORD_CHANGE_REQUIRED_EVENT = "billing:password-change-required";

let refreshRequest: Promise<void> | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function responseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const body = await response.text();
  if (!body) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return body;
  }
}

async function refreshSession(): Promise<void> {
  const response = await fetch(`${apiBase}/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  const body = await responseBody(response);
  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    throw new ApiError(
      errorBody?.error?.message || `Session refresh failed (${response.status}).`,
      response.status,
      errorBody?.error?.code,
    );
  }
}

function refreshOnce(): Promise<void> {
  if (!refreshRequest) {
    refreshRequest = refreshSession().finally(() => {
      refreshRequest = null;
    });
  }
  return refreshRequest;
}

function shouldRefreshOnUnauthorized(path: string): boolean {
  const endpoint = path.split("?")[0];
  return endpoint !== "/auth/login"
    && endpoint !== "/auth/refresh"
    && endpoint !== "/auth/logout";
}

async function sendRequest(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const request = {
    ...options,
    credentials: "include",
    headers,
  } satisfies RequestInit;
  let response = await fetch(`${apiBase}${path}`, request);
  if (response.status === 401 && shouldRefreshOnUnauthorized(path)) {
    try {
      await refreshOnce();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: error.message }));
      }
      throw error;
    }
    response = await fetch(`${apiBase}${path}`, request);
  }
  return response;
}

async function throwResponseError(response: Response, path: string): Promise<never> {
  const body = await responseBody(response);
  const errorBody = body as ApiErrorBody | null;
  const error = new ApiError(
    errorBody?.error?.message || `Request failed (${response.status}).`,
    response.status,
    errorBody?.error?.code,
  );
  if (error.code === "PASSWORD_CHANGE_REQUIRED") {
    window.dispatchEvent(new Event(PASSWORD_CHANGE_REQUIRED_EVENT));
  }
  if (response.status === 401 && shouldRefreshOnUnauthorized(path)) {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: error.message }));
  }
  throw error;
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await sendRequest(path, options);
  if (!response.ok) await throwResponseError(response, path);
  return await responseBody(response) as T;
}

export async function apiBlob(
  path: string,
  options: RequestInit = {},
): Promise<Blob> {
  const response = await sendRequest(path, options);
  if (!response.ok) await throwResponseError(response, path);
  return response.blob();
}

export function apiUrl(path: string): string {
  return `${apiBase}${path}`;
}
