import RepCamera from "./RepCamera";
import { movementFor } from "../camera/movements";
import DeleteMenu from "./DeleteMenu";
import ExercisePicker from "./ExercisePicker";
import React, { useEffect, useState } from "react";
import { Api } from "../api/client";
import { formatDate } from "./SessionsPanel";
import BarbellLoader from "./BarbellLoader";

export default function SessionDetailPanel({
  sessionId,
  exercises,
  onExercisesChanged,
  onBack,
  showToast,
}) {
  const [session, setSession] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);

  // Add set form state
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [setNumber, setSetNumber] = useState(1);
  const [weight, setWeight] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const movement = movementFor(
    exercises.find(ex => String(ex.id) === selectedExerciseId)?.name
  );
  const [reps, setReps] = useState("");
  const [rpe, setRpe] = useState("");

  // Live AI recommendation for currently selected exercise
  const [liveRec, setLiveRec] = useState(null);

  // Quick-add exercise form state
  const [newExerciseName, setNewExerciseName] = useState("");
  const [newExerciseMuscle, setNewExerciseMuscle] = useState("");

  const fetchSession = async () => {
    setLoading(true);
    try {
      const data = await Api.getSession(sessionId);
      setSession(data);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sessionId) fetchSession();
  }, [sessionId]);

  useEffect(() => {
    if (!selectedExerciseId) {
      setLiveRec(null);
      return;
    }
    let cancelled = false;
    Api.getExerciseRecommendation(Number(selectedExerciseId))
      .then((rec) => {
        if (!cancelled) setLiveRec(rec);
      })
      .catch(() => {
        if (!cancelled) setLiveRec(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedExerciseId, session]);

  useEffect(() => {
    const group = session?.exercises.find((item) => item.exercise_id === Number(selectedExerciseId));
    setSetNumber(1 + Math.max(0, ...(group?.sets || []).map((item) => item.set_number)));
  }, [session, selectedExerciseId]);

  const handleAddSet = async (e) => {
    e.preventDefault();
    try {
      await Api.createSet(sessionId, {
        exercise_id: parseInt(selectedExerciseId, 10),
        set_number: parseInt(setNumber, 10),
        weight: parseFloat(weight),
        reps: parseInt(reps, 10),
        rpe: rpe !== "" ? parseFloat(rpe) : null,
      });
      showToast("Set logged");
      setSetNumber((prev) => Number(prev) + 1);
      setWeight("");
      setReps("");
      setRpe("");
      await fetchSession();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  async function deleteRecord(set, exerciseName) {
    const message = set
      ? `Delete set ${set.set_number} of ${exerciseName}?`
      : `Delete the session for ${formatDate(session.date)} and all its sets?`;
    if (deleting || !window.confirm(message)) return;
    setDeleting(true);
    try {
      if (set) {
        await Api.deleteSet(sessionId, set.id);
        await fetchSession();
        showToast("Set deleted");
      } else {
        await Api.deleteSession(sessionId);
        showToast("Session deleted");
        onBack();
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setDeleting(false);
    }
  }

  const handleAddExercise = async (e) => {
    e.preventDefault();
    try {
      const created = await Api.createExercise(newExerciseName, newExerciseMuscle);
      setNewExerciseName("");
      setNewExerciseMuscle("");
      showToast("Exercise added");
      await onExercisesChanged();
      if (created?.id) setSelectedExerciseId(String(created.id));
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <section className="panel">
      <button type="button" className="btn-secondary" onClick={onBack}>
        ← Back to Sessions
      </button>

      {loading || !session ? (
        <BarbellLoader label="Loading workout sets…" />
      ) : (
        <>
          <div className="session-detail-header">
            <div className="record-actions">
              <div className="session-detail-date">{formatDate(session.date)}</div>
              <DeleteMenu label={`workout on ${formatDate(session.date)}`} disabled={deleting}
                onClick={() => deleteRecord()}>Delete session</DeleteMenu>
            </div>
            {session.notes && <div className="session-card-notes">{session.notes}</div>}
            <div className="session-summary-stats">
              <div className="stat-block">
                <div className="stat-value">{session.total_exercises}</div>
                <div className="stat-label">Exercises</div>
              </div>
              <div className="stat-block">
                <div className="stat-value">{session.total_sets}</div>
                <div className="stat-label">Sets</div>
              </div>
            </div>
          </div>

          {!session.exercises.length ? (
            <div className="empty-state">No sets logged yet. Add one below.</div>
          ) : (
            session.exercises.map((group) => {
              const maxWeight = Math.max(...group.sets.map((s) => s.weight));
              return (
                <div key={group.exercise_name} className="exercise-group">
                  <div className="exercise-group-name">{group.exercise_name}</div>
                  {group.sets.map((set, idx) => {
                    const isTop = set.weight === maxWeight;
                    return (
                      <div key={set.id || idx} className="set-row">
                        <span>Set {set.set_number}</span>
                        <span className={`weight-stamp ${isTop ? "is-pr" : ""}`}>
                          {set.weight}kg
                        </span>
                        <span>× {set.reps} reps</span>
                        {set.rpe != null && <span>RPE {set.rpe}</span>}
                        <DeleteMenu disabled={deleting}
                          label={`set ${set.set_number} of ${group.exercise_name}`}
                          onClick={() => deleteRecord(set, group.exercise_name)}>Delete set</DeleteMenu>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </>
      )}

      <div className="card form-card">
        <h3>Log Set</h3>
        {liveRec && (
          <div className={`recommendation-card status-${liveRec.status}`}>
            <div className="rec-header">
              <strong>
                Coach Target:{" "}
                {liveRec.recommended_weight != null ? `${liveRec.recommended_weight}kg` : "—"}
                {liveRec.recommended_reps_range ? ` × ${liveRec.recommended_reps_range} reps` : ""}
              </strong>
              <span className="rec-badge">{liveRec.status.replace("_", " ")}</span>
            </div>
            <div className="rec-rationale">{liveRec.rationale}</div>
          </div>
        )}

        <form onSubmit={handleAddSet}>
          <div className="form-group">
            <ExercisePicker exercises={exercises} value={selectedExerciseId} onChange={(id) => { setCameraOpen(false); setSelectedExerciseId(id); }} label="Exercise" />
          </div>
          {movement && (cameraOpen ? (
            <RepCamera movement={movement} onCancel={() => setCameraOpen(false)} onFinish={(count) => {
              setReps(String(count));
              setCameraOpen(false);
            }} />
          ) : <button type="button" className="btn-secondary" onClick={() => setCameraOpen(true)}>
            Count reps with camera
          </button>)}
          <div className="form-row">
            <div className="form-group">
              <label>Set #</label>
              <input
                type="number"
                min="1"
                required
                value={setNumber}
                onChange={(e) => setSetNumber(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Weight (kg)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                required
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Reps</label>
              <input
                type="number"
                min="1"
                required
                value={reps}
                onChange={(e) => setReps(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>RPE</label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="10"
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
              />
            </div>
          </div>
          <button type="submit" className="btn-primary" disabled={movement && cameraOpen}>
            Add Set
          </button>
        </form>
      </div>

      {Api.isAdmin() && <div className="card form-card">
        <h3>Quick Add Exercise</h3>
        <form onSubmit={handleAddExercise}>
          <div className="form-row">
            <input
              type="text"
              placeholder="Exercise name (e.g. Barbell Squat)"
              required
              value={newExerciseName}
              onChange={(e) => setNewExerciseName(e.target.value)}
            />
            <input
              type="text"
              placeholder="Muscle group (optional)"
              value={newExerciseMuscle}
              onChange={(e) => setNewExerciseMuscle(e.target.value)}
            />
            <button type="submit" className="btn-secondary">
              Add
            </button>
          </div>
        </form>
      </div>}
    </section>
  );
}