import React, { useEffect, useMemo, useState } from "react";
import { Api } from "../api/client";
import CalendarWidget, { toDateKey } from "./CalendarWidget";
import BarbellLoader from "./BarbellLoader";

export function formatDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function SessionsPanel({
  sessions,
  loading,
  onSessionsChanged,
  onOpenSession,
  showToast,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [sessionDate, setSessionDate] = useState(() => toDateKey(new Date()));
  const [sessionName, setSessionName] = useState("");
  const [sessionNotes, setSessionNotes] = useState("");
  const [highlightedDate, setHighlightedDate] = useState(null);

  const [reminders, setReminders] = useState([]);
  const [deletingWorkout, setDeletingWorkout] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const data = await Api.request(`/sessions/reminders?today=${toDateKey(new Date())}`);
        if (active) setReminders(data);
      } catch (err) {
        if (active) showToast(err.message, true);
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [sessions, showToast]);

  async function deleteWorkout(workout, label) {
    if (deletingWorkout || !window.confirm(`Delete ${label} on ${formatDate(workout.date)} and all its sets?`)) return;
    setDeletingWorkout(true);
    try {
      await Api.deleteSession(workout.id);
      await onSessionsChanged();
      showToast("Workout deleted");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setDeletingWorkout(false);
    }
  }

  const [merging, setMerging] = useState(false);

  async function mergeWorkout(event, source, label) {
    event.preventDefault();
    const destination = new FormData(event.currentTarget).get("destination");
    if (!destination || merging || deletingWorkout) return;
    const targetLabel = event.currentTarget.elements.destination.selectedOptions[0].text;
    if (!window.confirm(`Merge ${label} into ${targetLabel}? Both workouts’ sets and notes will be kept in one workout.`)) return;
    setMerging(true);
    try {
      await Api.mergeSessions(destination, source.id);
      await onSessionsChanged();
      showToast("Workouts merged");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setMerging(false);
    }
  }

  const [viewDate, setViewDate] = useState(() => new Date());
  const monthKey = toDateKey(viewDate).slice(0, 7);
  const sortedSessions = useMemo(
    () => sessions.filter((session) => session.date.slice(0, 7) === monthKey)
      .sort((a, b) => b.date.localeCompare(a.date)),
    [sessions, monthKey]
  );

  const handleOpenModal = () => {
    setSessionDate(toDateKey(new Date()));
    setSessionName("");
    setSessionNotes("");
    setModalOpen(true);
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    try {
      const created = await Api.createSession(sessionDate, sessionNotes, sessionName);
      setModalOpen(false);
      showToast("Session created");
      await onSessionsChanged();
      onOpenSession(created.id);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleHighlightDate = (dateKey) => {
    setHighlightedDate(dateKey);
    const el = document.querySelector(`.session-card[data-date="${dateKey}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setHighlightedDate(null), 900);
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Workout Sessions</h2>
        <button type="button" className="btn-primary" onClick={handleOpenModal}>
          + New Session
        </button>
      </div>

      <CalendarWidget
        sessions={sortedSessions}
        viewDate={viewDate}
        onMonthChange={setViewDate}
        onSelectSession={onOpenSession}
        onHighlightDate={handleHighlightDate}
      />

      {reminders.length > 0 && (
        <aside className="card">
          <h3>Training reminders</h3>
          <p>It’s been at least a week since your last logged set for these muscle groups.</p>
          <ul>{reminders.map(({ muscle_group, days_since }) => (
            <li key={muscle_group}>{muscle_group} · {days_since} days ago</li>
          ))}</ul>
        </aside>
      )}

      <div id="sessions-list">
        {loading ? (
          <BarbellLoader label="Loading sessions…" />
        ) : !sortedSessions.length ? (
          <div className="empty-state">
            No workouts recorded for this month.
          </div>
        ) : (
          sortedSessions.map((workout, index) => {
            const startsDay = sortedSessions[index - 1]?.date !== workout.date;
            const firstIndex = sortedSessions.findIndex((session) => session.date === workout.date);
            const label = workout.name || `Workout ${index - firstIndex + 1}`;
            const destinations = sortedSessions.filter(
              (session) => session.date === workout.date && session.id !== workout.id
            );
            return (
              <React.Fragment key={workout.id}>
                {startsDay && <h3>{formatDate(workout.date)}</h3>}
                <div
                  className="session-card workout-row"
                  data-date={workout.date}
                  style={highlightedDate === workout.date
                    ? { borderColor: "var(--accent)", background: "var(--surface-raised)" }
                    : undefined}
                >
                  <button type="button" className="workout-open"
                    onClick={() => onOpenSession(workout.id)}>
                    <span className="session-card-date">{label}</span>
                    {workout.notes && <span className="session-card-notes">{workout.notes}</span>}
                  </button>
                  <details className="workout-actions">
                    <summary aria-label={`Actions for ${label} on ${formatDate(workout.date)}`}>⋯</summary>
                    <div className="workout-actions-panel">
                      <button type="button" className="btn-secondary" onClick={async () => {
                        const name = window.prompt("Workout name (up to 100 characters)", workout.name || "");
                        if (!name?.trim()) return;
                        if (name.trim().length > 100) return showToast("Use 100 characters or fewer.", true);
                        try {
                          await Api.request(`/sessions/${workout.id}`, { method: "PATCH", body: JSON.stringify({ name: name.trim() }) });
                          await onSessionsChanged();
                          showToast("Workout renamed");
                        } catch (err) { showToast(err.message, true); }
                      }}>Rename workout</button>
                      <form onSubmit={(event) => mergeWorkout(event, workout, label)}>
                        <select name="destination" defaultValue="" required
                          disabled={!destinations.length || merging || deletingWorkout}
                          aria-label={`Merge ${label} into`}>
                          <option value="" disabled>Merge into…</option>
                          {destinations.map((destination) => (
                            <option key={destination.id} value={destination.id}>
                              {destination.name || `Workout ${sortedSessions.indexOf(destination) - firstIndex + 1}`}
                              {destination.notes ? ` · ${destination.notes}` : ""}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="btn-secondary"
                          disabled={!destinations.length || merging || deletingWorkout}>
                          Merge
                        </button>
                      </form>
                      <button type="button" className="btn-secondary" disabled={deletingWorkout || merging}
                        aria-label={`Delete ${label} on ${formatDate(workout.date)}`}
                        onClick={() => deleteWorkout(workout, label)}>Delete workout</button>
                    </div>
                  </details>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3>New Workout Session</h3>
            <form onSubmit={handleCreateSession}>
              <div className="form-group">
                <label htmlFor="workout-name">Workout name (optional)</label>
                <input id="workout-name" maxLength={100} placeholder="e.g. Upper body"
                  value={sessionName} onChange={(event) => setSessionName(event.target.value)} />
              </div>
              <div className="form-group">
                <label>Date</label>
                <input
                  type="date"
                  required
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input
                  type="text"
                  placeholder="Push day, heavy bench..."
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}