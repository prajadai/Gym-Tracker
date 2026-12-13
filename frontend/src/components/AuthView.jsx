import React, { useState } from "react";
import { Api } from "../api/client";

export default function AuthView({ onAuthenticated }) {
  const [tab, setTab] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setPassword("");
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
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
          }[tab]}</h1>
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
          <div className="form-group">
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
          </div>
          <div className="form-group">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={tab !== "login" ? 8 : undefined}
              autoComplete={tab === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button type="submit" className="btn-primary full-width" disabled={submitting}>
            {submitting
              ? "Please wait…"
              : tab === "login"
              ? "Log In"
              : "Create Account"}
          </button>
        </form>

      </div>
    </section>
  );
}
