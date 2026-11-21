import { useState, type FormEvent } from "react";
import { Check, KeyRound } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export function PasswordChangePage() {
  const { user, changePassword } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (user?.role !== "client") {
    return <Navigate to={user?.role === "admin" ? "/admin" : "/login"} replace />;
  }
  const clientUser = user;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      navigate(
        clientUser.mustChangePassword
          ? clientUser.onboardingCompleted ? "/app" : "/setup"
          : "/app/settings",
        { replace: true, state: location.state },
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Your password could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  const required = clientUser.mustChangePassword;

  return (
    <main className="password-change-screen">
      <section className="surface-panel password-change-card">
        <span className="password-change-icon"><KeyRound size={22} /></span>
        <p className="eyebrow">{required ? "Account security" : "Client workspace"}</p>
        <h1>{required ? "Set a permanent password" : "Change your password"}</h1>
        <p className="subtle-copy">
          {required
            ? "Your administrator provided a temporary password. Replace it now to continue to your company workspace."
            : "Enter your current password and choose a new password for your account."}
        </p>
        {error && <div className="notice notice--error" role="alert">{error}</div>}
        <form className="password-change-form" onSubmit={(event) => void submit(event)}>
          <label className="field">
            <span>{required ? "Temporary password" : "Current password"}</span>
            <input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              maxLength={72}
            />
          </label>
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              minLength={12}
              maxLength={72}
            />
            <small>Use at least 12 characters. Passwords are limited to 72 UTF-8 bytes.</small>
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              minLength={12}
              maxLength={72}
            />
          </label>
          <button className="button button--primary password-change-submit" type="submit" disabled={busy}>
            {busy ? "Saving password…" : "Save password"}
            {!busy && <Check size={17} />}
          </button>
        </form>
      </section>
    </main>
  );
}
