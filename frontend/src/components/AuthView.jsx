import React, { useEffect, useState } from "react";
import { Api } from "../api/client";

export default function AuthView({ onAuthenticated }) {
  const [tab, setTab] = useState("login");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [code, setCode] = useState("");
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setUsername("");
    setVerificationToken("");
    setCode("");
    setPassword("");
    setError("");
  };

  async function sendCode() {
    setError("");
    setSubmitting(true);
    try {
      await Api.sendSignupCode(email);
      setCode("");
      setTab("verify");
      setSeconds(60);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (tab === "register") return sendCode();
    setError("");
    setSubmitting(true);
    try {
      if (tab === "verify") {
        const result = await Api.verifySignupCode(email, code);
        setVerificationToken(result.verification_token);
        setCode("");
        setTab("setup");
        return;
      }
      if (tab === "setup") {
        await Api.register(email, username, password, verificationToken);
        switchTab("login");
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
            verify: "Verify your email",
            setup: "Choose your username",
          }[tab]}</h1>
        </header>

        <div className="auth-tabs">
          <button
            type="button"
            disabled={submitting}
            className={`tab-btn ${tab === "login" ? "active" : ""}`}
            onClick={() => switchTab("login")}
          >
            Login
          </button>
          <button
            type="button"
            disabled={submitting}
            className={`tab-btn ${tab !== "login" ? "active" : ""}`}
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
              readOnly={tab === "verify" || tab === "setup" || submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {tab === "verify" && <div className="form-group">
            <label htmlFor="signup-code">6-digit email code</label>
            <input id="signup-code" type="text" inputMode="numeric" autoComplete="one-time-code"
              required pattern="[0-9]{6}" maxLength={6} value={code}
              onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} />
            <small>Check your inbox or spam folder. The code expires in 10 minutes.</small>
            <div className="form-row">
              <button type="button" className="btn-secondary" disabled={submitting || seconds > 0}
                onClick={sendCode}>{seconds ? `Resend in ${seconds}s` : "Resend code"}</button>
              <button type="button" className="btn-secondary" disabled={submitting}
                onClick={() => switchTab("register")}>Change email</button>
            </div>
          </div>}
          {tab === "setup" && <div className="form-group">
            <label htmlFor="auth-username">Username</label>
            <input id="auth-username" required autoComplete="nickname" minLength={3} maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}" value={username}
              onChange={event => setUsername(event.target.value)} />
            <small>3–32 characters. Start with a letter or number. Dots, underscores and hyphens are allowed.</small>
          </div>}
          {(tab === "login" || tab === "setup") && <div className="form-group">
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
          </div>}
          {error && <p className="error-text" role="alert">{error}</p>}
          <button type="submit" className="btn-primary full-width" disabled={submitting}>
            {submitting ? "Please wait…" : {
              login: "Log In", register: "Send verification code",
              verify: "Verify code", setup: "Create account",
            }[tab]}
          </button>
          {tab === "setup" && <button type="button" className="btn-secondary full-width"
            disabled={submitting} onClick={() => switchTab("register")}>Start over</button>}
        </form>

      </div>
    </section>
  );
}
