import { cache, cached, flush } from "./api/outbox";
import { WeightProvider } from "./components/WeightUnits";
import AdminPanel from "./components/AdminPanel";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Api } from "./api/client";
import AuthView from "./components/AuthView";
import SessionsPanel from "./components/SessionsPanel";
import SessionDetailPanel from "./components/SessionDetailPanel";
import ProgressPanel from "./components/ProgressPanel";
import Toast from "./components/Toast";

const MealsPanel = React.lazy(() => import("./components/MealsPanel"));
const THEME_KEY = "nextrep_theme";

export default function App() {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem(THEME_KEY) || "dark";
  });

  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const valid = Api.isTokenValid();
    if (valid) {
      Api._scheduleExpiryLogout(Api.getToken());
    } else {
      Api.clearToken();
    }
    return valid;
  });

  const [username, setUsername] = useState("");
  const [activeView, setActiveView] = useState(() => sessionStorage.getItem("workout:" + Api.owner()) ? "session-detail-panel" : "sessions-panel");
  const [selectedSessionId, setSelectedSessionId] = useState(() => Number(sessionStorage.getItem("workout:" + Api.owner())) || null);
  const [sessions, setSessions] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const handleLogout = useCallback(
    (expiredMessage = null) => {
      sessionStorage.removeItem("workout:" + Api.owner());
      Api.clearToken();
      setIsAuthenticated(false);
      setUsername("");
      setSelectedSessionId(null);
      setSessions([]);
      setExercises([]);
      setActiveView("sessions-panel");
      if (expiredMessage) showToast(expiredMessage, true);
    },
    [showToast]
  );

  useEffect(() => {
    Api.onSessionExpired = () => {
      handleLogout("Session expired. Please log in again.");
    };
  }, [handleLogout]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const data = await Api.listSessions();
      cache("sessions", data);
      setSessions(data);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setLoadingSessions(false);
    }
  }, [showToast]);

  const loadExercises = useCallback(async () => {
    try {
      const data = await Api.listExercises();
      cache("exercises", data);
      setExercises(data);
    } catch (err) {
      showToast(err.message, true);
    }
  }, [showToast]);

  useEffect(() => {
    if (isAuthenticated) {
      setSessions(cached("sessions") || []);
      setExercises(cached("exercises") || []);
      const sync = () => { void flush(); };
      sync();
      window.addEventListener("online", sync);
      document.addEventListener("visibilitychange", sync);
      const timer = setInterval(sync, 5000);
      loadSessions();
      loadExercises();
      let active = true;
      Api.request("/auth/me").then(profile => {
        if (active) setUsername(profile.username);
      }).catch(err => { if (active) showToast(err.message, true); });
      return () => { active = false; clearInterval(timer); window.removeEventListener("online", sync); document.removeEventListener("visibilitychange", sync); };
    }
  }, [isAuthenticated, loadSessions, loadExercises, showToast]);

  const handleOpenSession = (sessionId) => {
    sessionStorage.setItem("workout:" + Api.owner(), sessionId);
    setSelectedSessionId(sessionId);
    setActiveView("session-detail-panel");
  };

  const handleBackToSessions = () => {
    sessionStorage.removeItem("workout:" + Api.owner());
    setActiveView("sessions-panel");
    loadSessions();
  };

  const themeButton = (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );

  return (
    <>
      {!isAuthenticated ? (
        <>
          <div style={{ position: "fixed", top: 16, left: 20, zIndex: 30 }}>
            {themeButton}
          </div>
          <AuthView onAuthenticated={() => setIsAuthenticated(true)} />
        </>
      ) : (
        <WeightProvider><div id="app-view">
          <header className="top-nav">
            <div className="top-nav-left">
              {themeButton}
              <div className="brand-header">
                <span className="brand-barbell" aria-hidden="true" />
                <button type="button" className="brand-title brand-home" onClick={handleBackToSessions}>
                  NextRep
                </button>
              </div>
              {username && <div className="user-badge" title={username}>
                <span aria-hidden="true">{Api.getSticker()}</span><bdi>{username}</bdi>
              </div>}
            </div>

            <nav className="nav-links">
              <button
                type="button"
                className={`nav-btn ${
                  activeView === "sessions-panel" || activeView === "session-detail-panel"
                    ? "active"
                    : ""
                }`}
                onClick={() => setActiveView("sessions-panel")}
              >
                Sessions
              </button>
              <button
                type="button"
                className={`nav-btn ${activeView === "progress-panel" ? "active" : ""}`}
                onClick={() => setActiveView("progress-panel")}
              >
                Progress
              </button>
              <button type="button" className={`nav-btn ${activeView === "meals-panel" ? "active" : ""}`}
                onClick={() => setActiveView("meals-panel")}>Meals</button>
              {Api.isAdmin() && (
                <button type="button" className={`nav-btn ${activeView === "admin-panel" ? "active" : ""}`}
                  onClick={() => setActiveView("admin-panel")}>Admin</button>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleLogout()}
              >
                Logout
              </button>
            </nav>
          </header>

          <main className="main-content">
            {activeView === "sessions-panel" && (
              <SessionsPanel exercises={exercises}
                sessions={sessions}
                loading={loadingSessions}
                onSessionsChanged={loadSessions}
                onOpenSession={handleOpenSession}
                showToast={showToast}
              />
            )}

            {activeView === "session-detail-panel" && (
              <SessionDetailPanel
                sessionId={selectedSessionId}
                exercises={exercises}
                onExercisesChanged={loadExercises}
                onBack={handleBackToSessions}
                showToast={showToast}
              />
            )}

            {activeView === "meals-panel" && (
              <React.Suspense fallback={<p>Loading diary…</p>}>
                <MealsPanel showToast={showToast} />
              </React.Suspense>
            )}

            {activeView === "admin-panel" && Api.isAdmin() && <AdminPanel exercises={exercises} onRecordsChanged={() => Promise.all([loadExercises(), loadSessions()])} />}

            {activeView === "progress-panel" && (
              <ProgressPanel
                exercises={exercises}
                theme={theme}
                showToast={showToast}
              />
            )}
          </main>
        </div></WeightProvider>
      )}

      <Toast toast={toast} />
    </>
  );
}
