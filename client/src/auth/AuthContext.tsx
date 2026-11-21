import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  api,
  PASSWORD_CHANGE_REQUIRED_EVENT,
  SESSION_EXPIRED_EVENT,
} from "../lib/api";
import type { SessionUser } from "../types";

type AuthResponse = { user: SessionUser };

type AuthContextValue = {
  user: SessionUser | null;
  loading: boolean;
  sessionError: string;
  signIn: (login: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const sessionRequest = useRef<Promise<void> | null>(null);

  const loadSession = useCallback(async () => {
    try {
      const current = await api<AuthResponse>("/auth/me");
      setUser(current.user);
      setSessionError("");
    } catch (error) {
      setUser(null);
      setSessionError(error instanceof ApiError && error.status === 401
        ? ""
        : error instanceof Error ? error.message : "Unable to restore your session.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    sessionRequest.current ??= loadSession();
    void sessionRequest.current.finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadSession]);

  useEffect(() => {
    function handleSessionExpired(event: Event) {
      const message = event instanceof CustomEvent && typeof event.detail === "string"
        ? event.detail
        : "Your session has expired. Sign in again.";
      setUser(null);
      setSessionError(message);
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    function handlePasswordChangeRequired() {
      setUser((current) => current ? { ...current, mustChangePassword: true } : current);
    }
    window.addEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, handlePasswordChangeRequired);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
      window.removeEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, handlePasswordChangeRequired);
    };
  }, []);

  const signIn = useCallback(async (login: string, password: string) => {
    const result = await api<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ login, password }),
    });
    setUser(result.user);
    setSessionError("");
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const result = await api<AuthResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    setUser(result.user);
    setSessionError("");
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api<void>("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const result = await api<AuthResponse>("/auth/me");
    setUser(result.user);
  }, []);

  const value = useMemo(
    () => ({ user, loading, sessionError, signIn, changePassword, signOut, refreshUser }),
    [user, loading, sessionError, signIn, changePassword, signOut, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
