import { workoutToday } from "../workoutDate";
import React, { useEffect, useMemo, useState } from "react";
import { Api } from "../api/client";
import CalendarWidget, { toDateKey } from "./CalendarWidget";
import WorkoutDraft from "./WorkoutDraft";
import BarbellLoader from "./BarbellLoader";

const PAGE_SIZE = 5;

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
  exercises, sessions,
  loading, error,
  onSessionsChanged,
  onOpenSession,
  showToast,
}) {
  useEffect(() => {
    if ((sessions.length || !loading) && !error && (sessions.length || performance.getEntriesByName("nextrep.sessions.requested").length)
        && !performance.getEntriesByName("nextrep.sessions.ready").length) {
      requestAnimationFrame(() => {
        if (!performance.getEntriesByName("nextrep.sessions.ready").length)
          performance.measure("nextrep.sessions.ready", {start: 0, end: performance.now()});
      });
    }
  }, [loading, sessions, error]);
  const [modalOpen, setModalOpen] = useState(false);
  const [sessionDate, setSessionDate] = useState(workoutToday);
  const [sessionName, setSessionName] = useState("");
  const [sessionNotes, setSessionNotes] = useState("");
  const [selectedDay, setSelectedDay] = useState(null);
  const [page, setPage] = useState(1);
  const [today, setToday] = useState(() => toDateKey(new Date()));

  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = setTimeout(() => setToday(toDateKey(new Date())), midnight - Date.now());
    return () => clearTimeout(timer);
  }, [today]);

  const [reminders, setReminders] = useState([]);
  const [deletingWorkout, setDeletingWorkout] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        setToday(toDateKey(new Date()));
        const data = await Api.request(`/sessions/reminders?today=${today}`);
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
  }, [sessions, showToast, today]);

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
  const recent = useMemo(() => {
    const start = new Date(today + "T12:00:00");
    start.setDate(start.getDate() - 13);
    const firstDay = toDateKey(start);
    return sessions.filter(session => session.date >= firstDay && session.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [sessions, today]);
  const pages = Math.max(1, Math.ceil(recent.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = recent.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedWorkouts = sessions.filter(session => session.date === selectedDay);

  const handleOpenModal = () => {
    setSessionDate(workoutToday());
    setSessionName("");
    setSessionNotes("");
    setModalOpen(true);
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    if (sessionDate > workoutToday()) return showToast("Choose today or an earlier workout date.", true);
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

  function renderWorkouts(workouts) {
    return workouts.map((workout, index) => {
      const startsDay = workouts[index - 1]?.date !== workout.date;
      const sameDay = sessions.filter(session => session.date === workout.date);
      const label = workout.name || `Workout ${sameDay.indexOf(workout) + 1}`;
      const destinations = sameDay.filter(session => session.id !== workout.id);
      return (
        <React.Fragment key={workout.id}>
          {startsDay && <h3>{formatDate(workout.date)}</h3>}
          <div className="session-card workout-row">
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
                        {destination.name || `Workout ${sameDay.indexOf(destination) + 1}`}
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
    });
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Workout Sessions</h2>
        <button type="button" className="btn-primary" onClick={handleOpenModal}>
          + New Session
        </button>
      </div>

      <WorkoutDraft exercises={exercises} onSaved={onSessionsChanged} showToast={showToast} />
      <div className="sessions-layout">
        <div className="sessions-calendar">
          <CalendarWidget
            sessions={sessions}
            viewDate={viewDate}
            onMonthChange={date => { setViewDate(date); setSelectedDay(null); }}
            onSelectSession={onOpenSession}
            onSelectDay={setSelectedDay}
          />

          {selectedWorkouts.length > 0 && (
            <div className="calendar-selection">
              <button type="button" className="btn-secondary" onClick={() => setSelectedDay(null)}>Close</button>
              {renderWorkouts(selectedWorkouts)}
            </div>
          )}

          {reminders.length > 0 && (
            <aside className="card">
              <h3>Training reminders</h3>
              <p>It’s been at least a week since your last logged set for these muscle groups.</p>
              <ul>{reminders.map(({ muscle_group, days_since }) => (
                <li key={muscle_group}>{muscle_group} · {days_since} days ago</li>
              ))}</ul>
            </aside>
          )}
        </div>
        <div id="sessions-list">
          <div className="recent-heading">
            <strong>Last 14 days</strong>
            {pages > 1 && <nav aria-label="Workout pages">
              <button type="button" className="btn-icon" aria-label="Previous page"
                disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>‹</button>
              <span aria-live="polite">{currentPage} / {pages}</span>
              <button type="button" className="btn-icon" aria-label="Next page"
                disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>›</button>
            </nav>}
          </div>
          {error && <p role="alert">{error} <button onClick={onSessionsChanged}>Retry</button></p>}
          {loading && sessions.length > 0 && <small role="status">Refreshing workouts…</small>}
          {loading && !sessions.length ? (
            <BarbellLoader label="Loading sessions…" />
          ) : error && !sessions.length ? null : !recent.length ? (
            <div className="empty-state">
              No workouts in the last 14 days. Select a date on the calendar to view older workouts.
            </div>
          ) : (
            renderWorkouts(visible)
          )}
        </div>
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
                  max={workoutToday()} onFocus={e => { e.currentTarget.max = workoutToday(); }}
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