import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, FileCheck2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../lib/api";
import { initials } from "../components/ui";

type LoginLocationState = {
  from?: { pathname?: string };
  error?: string;
};

function homeForRole(role: "admin" | "client", onboardingCompleted: boolean): string {
  if (role === "admin") return "/admin";
  return onboardingCompleted ? "/app" : "/setup";
}

export function LoginPage() {
  const { user, loading, sessionError, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const state = location.state as LoginLocationState | null;
  const redirect = state?.from?.pathname;

  if (loading) {
    return <div className="full-loading" role="status">Checking your session…</div>;
  }
  if (user) {
    return <Navigate to={homeForRole(user.role, user.onboardingCompleted)} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(login.trim(), password);
      navigate(redirect && redirect !== "/login" ? redirect : "/", { replace: true });
    } catch (requestError) {
      const message = requestError instanceof ApiError
        ? requestError.message
        : "We couldn’t reach the billing service. Check your connection and try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-story" aria-label="Billing desk">
        <div className="login-story__top">
          <span className="brand-mark brand-mark--light" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>Billing desk</span>
        </div>
        <div className="login-story__content">
          <span className="story-chip"><span /> Billing workspace</span>
          <h1>Company billing, kept in order.</h1>
          <p>Manage company details, buyers, bills, and every saved version from one workspace.</p>

          <div className="story-document" aria-label="A preview of the billing workflow">
            <div className="story-document__header">
              <span className="story-document__icon"><FileCheck2 size={17} /></span>
              <span>
                <strong>Bill workspace</strong>
                <small>Company records and bill history</small>
              </span>
              <span className="story-document__status"><span /> Ready</span>
            </div>
            <div className="story-document__body">
              <div className="story-document__line story-document__line--wide" />
              <div className="story-document__line story-document__line--short" />
              <div className="story-document__rule" />
              <div className="story-document__row"><span>Buyer details</span><span className="story-check"><ShieldCheck size={14} /></span></div>
              <div className="story-document__row"><span>Bill versions</span><span className="story-check"><ShieldCheck size={14} /></span></div>
              <div className="story-document__row"><span>PDF and print</span><span className="story-check"><ShieldCheck size={14} /></span></div>
            </div>
            <div className="story-document__footer">
              <span>Built around your company profile</span>
              <span className="story-document__spark" aria-hidden="true">···</span>
            </div>
          </div>
        </div>
        <div className="login-story__footer">
          <span>Private workspaces</span>
          <span>Role-based access</span>
          <span>Version history</span>
        </div>
        <div className="login-orbit login-orbit--one" aria-hidden="true" />
        <div className="login-orbit login-orbit--two" aria-hidden="true" />
      </section>

      <section className="login-form-side">
        <div className="login-form-wrap">
          <div className="login-form-mobile-brand">
            <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>Billing desk</span>
          </div>
          <div className="login-heading">
            <span className="login-avatar">{initials("BD")}</span>
            <p className="eyebrow">Welcome back</p>
            <h2>Sign in to your workspace</h2>
            <p>Use the email or username provided by your administrator.</p>
          </div>

          {(error || state?.error || sessionError) && (
            <div className="notice notice--error login-error" role="alert">
              {error || state?.error || sessionError}
            </div>
          )}

          <form className="login-form" onSubmit={(event) => void handleSubmit(event)}>
            <div className="field">
              <label htmlFor="login">Email or username</label>
              <input
                autoComplete="username"
                autoCapitalize="none"
                id="login"
                name="login"
                required
                value={login}
                onChange={(event) => setLogin(event.target.value)}
              />
            </div>
            <div className="field">
              <div className="field__label-row">
                <label htmlFor="password">Password</label>
              </div>
              <div className="password-field">
                <LockKeyhole aria-hidden="true" size={17} />
                <input
                  autoComplete="current-password"
                  id="password"
                  name="password"
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <button className="button button--primary button--wide login-submit" type="submit" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
              {!submitting && <ArrowRight aria-hidden="true" size={17} />}
            </button>
          </form>

          <div className="login-assurance">
            <ShieldCheck aria-hidden="true" size={16} />
            <span>Your account access is managed by your platform administrator.</span>
          </div>
          <p className="login-support">Unable to access your account? Please contact your administrator.</p>
          <p className="login-copyright">Billing desk · Client Billing Platform</p>
        </div>
      </section>
    </main>
  );
}
