import React, { useState } from "react";
import { Api } from "../api/client";

export default function AuthView({ onAuthenticated }) {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("reset"));
  const [tab, setTab] = useState(token ? "reset" : "login");
  const [notice, setNotice] = useState("");
  React.useEffect(() => {
    if (token) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [token]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setPassword("");
    setNotice("");
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (tab === "forgot" || tab === "reset") {
        const resetting = tab === "reset";
        const result = await Api.request(resetting ? "/auth/reset-password" : "/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify(resetting ? { token, password } : { email }),
        });
        if (resetting) {
          Api.clearToken();
          switchTab("login");
        }
        setNotice(result.detail);
        return;
      }
      if (tab === "register") {
        await Api.register(email, password);
      }
      await Api.login(email, password);
      onAuthenticated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="auth-view" className="auth-container">
      <div className="auth-card">
        <header className="auth-heading">
          <div className="auth-wordmark">
            <span className="brand-barbell" aria-hidden="true" />
            NextRep
          </div>
          <h1>{{
            login: "Welcome back",
            register: "Create your account",
            forgot: "Recover your account",
            reset: "Set a new password",
          }[tab]}</h1>
          {tab === "forgot" && <p>Enter the email you use for NextRep.</p>}
        </header>

        <div className="auth-tabs">
          <button
            type="button"
            className={`tab-btn ${tab === "login" ? "active" : ""}`}
            onClick={() => switchTab("login")}
          >
            Login
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "register" ? "active" : ""}`}
            onClick={() => switchTab("register")}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {tab !== "reset" && <div className="form-group">
            <label htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              placeholder="you@example.com"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>}
          {tab !== "forgot" && <div className="form-group">
            <label htmlFor="auth-password">{tab === "reset" ? "New password" : "Password"}</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={tab !== "login" ? 8 : undefined}
              autoComplete={tab === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>}
          {notice && <p role="status">{notice}</p>}
          {error && <p className="error-text" role="alert">{error}</p>}
          <button type="submit" className="btn-primary full-width" disabled={submitting}>
            {submitting
              ? "Please wait…"
              : tab === "login"
              ? "Log In"
              : tab === "forgot" ? "Email reset link" : tab === "reset" ? "Save new password" : "Create Account"}
          </button>
        </form>
        {tab === "login" && <button type="button" className="auth-recover"
          onClick={() => switchTab("forgot")}>Forgot password?</button>}
      </div>
    </section>
  );
}