import { cache, cached, flush } from "./api/outbox";
import { WeightProvider } from "./components/WeightUnits";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Api } from "./api/client";
import AuthView from "./components/AuthView";
import SessionsPanel from "./components/SessionsPanel";
import SessionDetailPanel from "./components/SessionDetailPanel";

import LogoutDialog from "./components/LogoutDialog";
import Sidebar from "./components/Sidebar";
import Toast from "./components/Toast";

function lazyScreen(load) {
  return React.lazy(() => load().catch(() => ({
    default: () => <p role="alert">This screen could not load. Check your connection and <button onClick={() => window.location.reload()}>reload NextRep</button>.</p>
  })));
}
const AdminPanel = lazyScreen(() => import("./components/AdminPanel"));
const ProgressPanel = lazyScreen(() => import("./components/ProgressPanel"));
const BodyPanel = lazyScreen(() => import("./components/BodyPanel"));
const MealsPanel = lazyScreen(() => import("./components/MealsPanel"));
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
  const [activeView, setActiveView] = useState(() => {
    const owner = Api.owner();
    const saved = sessionStorage.getItem("view:" + owner);
    if (["sessions-panel", "progress-panel", "meals-panel", "body-panel"].includes(saved)) return saved;
    if (saved === "admin-panel" && Api.isAdmin()) return saved;
    if ((!saved || saved === "session-detail-panel") && Number(sessionStorage.getItem("workout:" + owner)) > 0)
      return "session-detail-panel";
    return "sessions-panel";
  });
  function navigate(view) {
    sessionStorage.setItem("view:" + Api.owner(), view);
    setActiveView(view);
  }
  const [selectedSessionId, setSelectedSessionId] = useState(() => Number(sessionStorage.getItem("workout:" + Api.owner())) || null);
  const [sessions, setSessions] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [sessionsError, setSessionsError] = useState("");
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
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
      sessionStorage.removeItem("view:" + Api.owner());
      sessionStorage.removeItem("workout:" + Api.owner());
      setLogoutOpen(false);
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
    performance.mark("nextrep.sessions.requested");
    setSessionsError("");
    setLoadingSessions(true);
    try {
      const data = await Api.listSessions();
      cache("sessions", data);
      setSessions(data);
    } catch (err) {
      setSessionsError("Could not refresh workouts.");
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
    navigate("session-detail-panel");
  };

  const handleBackToSessions = () => {
    sessionStorage.removeItem("workout:" + Api.owner());
    navigate("sessions-panel");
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
          <Sidebar activeView={activeView} navigate={navigate} onHome={handleBackToSessions}
            username={username} themeButton={themeButton} onLogout={() => setLogoutOpen(true)} />

          <main className="main-content"><React.Suspense fallback={<p role="status">Loading screen…</p>}>
            {activeView === "sessions-panel" && (
              <SessionsPanel exercises={exercises}
                sessions={sessions}
                loading={loadingSessions} error={sessionsError}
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

            {activeView === "body-panel" && <BodyPanel showToast={showToast} />}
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
          </React.Suspense></main>
        </div></WeightProvider>
      )}

      {logoutOpen && <LogoutDialog onCancel={() => setLogoutOpen(false)} onLogout={() => handleLogout()} />}
      <Toast toast={toast} />
    </>
  );
}
