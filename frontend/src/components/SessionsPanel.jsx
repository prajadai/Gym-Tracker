import React, { useMemo, useState } from "react";
import { Api } from "../api/client";
import CalendarWidget from "./CalendarWidget";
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
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sessionNotes, setSessionNotes] = useState("");
  const [highlightedDate, setHighlightedDate] = useState(null);

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => new Date(b.date) - new Date(a.date)),
    [sessions]
  );

  const handleOpenModal = () => {
    setSessionDate(new Date().toISOString().slice(0, 10));
    setSessionNotes("");
    setModalOpen(true);
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    try {
      const created = await Api.createSession(sessionDate, sessionNotes);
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
        sessions={sessions}
        onSelectSession={onOpenSession}
        onHighlightDate={handleHighlightDate}
      />

      <div id="sessions-list">
        {loading ? (
          <BarbellLoader label="Loading sessions…" />
        ) : !sortedSessions.length ? (
          <div className="empty-state">
            No sessions yet. Log your first workout to get started.
          </div>
        ) : (
          sortedSessions.map((s) => {
            const isHighlighted = highlightedDate === s.date;
            return (
              <div
                key={s.id}
                className="session-card"
                data-date={s.date}
                style={
                  isHighlighted
                    ? { borderColor: "var(--accent)", background: "var(--surface-raised)" }
                    : undefined
                }
                onClick={() => onOpenSession(s.id)}
              >
                <div>
                  <div className="session-card-date">{formatDate(s.date)}</div>
                  {s.notes && <div className="session-card-notes">{s.notes}</div>}
                </div>
              </div>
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