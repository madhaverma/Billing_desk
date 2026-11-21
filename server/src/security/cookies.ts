import type { CookieOptions } from "express";
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from "./tokens.js";

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";

export function authCookieOptions(isProduction: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/api",
  };
}

export function setAuthCookies(
  response: import("express").Response,
  accessToken: string,
  refreshToken: string,
  isProduction: boolean,
): void {
  const options = authCookieOptions(isProduction);
  response.cookie(ACCESS_COOKIE, accessToken, {
    ...options,
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  response.cookie(REFRESH_COOKIE, refreshToken, {
    ...options,
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

export function clearAuthCookies(
  response: import("express").Response,
  isProduction: boolean,
): void {
  const options = authCookieOptions(isProduction);
  response.clearCookie(ACCESS_COOKIE, options);
  response.clearCookie(REFRESH_COOKIE, options);
}
