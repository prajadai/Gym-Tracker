import ExerciseTable from "./ExerciseTable";
import RestClock from "./RestClock";
import { cached, cache, enqueue, pending, appendSet, discard } from "../api/outbox";
import TargetCard from "./TargetCard";
import { useWeightUnit, useWeightInput, WeightSwitch } from "./WeightUnits";
import { formatWeight } from "../units";
import { setSummary } from "./setSummary";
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
  const unit = useWeightUnit();
  const path = "/workout-sets/" + sessionId;
  const [base, setSession] = useState(() => cached(path));
  const [, redraw] = useState(0);
  useEffect(() => {
    const update = () => { setSession(cached(path)); redraw(n => n + 1); };
    window.addEventListener("workout-sync", update);
    window.addEventListener("storage", update);
    return () => { window.removeEventListener("workout-sync", update); window.removeEventListener("storage", update); };
  }, [path]);
  const session = pending().filter(row => row.path === path || row.path === path + "/batch").reduce((value,row) =>
    (row.data.sets || [row.data]).reduce((detail,set,index) => appendSet(detail, {...set,
      client_id:set.client_id || row.data.client_id + ":" + index, queueId:row.data.client_id,
      status:row.error || "Pending"}, row.name), value), base);
  const modeKey = "logging-mode:" + Api.owner() + ":" + sessionId;
  const [tableMode, setTableMode] = useState(() => sessionStorage.getItem(modeKey) !== "single");
  function chooseMode(table) {
    sessionStorage.setItem(modeKey, table ? "table" : "single");
    setTableMode(table);
  }
  const [deleting, setDeleting] = useState(false);

  // Add set form state
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [setNumber, setSetNumber] = useState(1);
  const weight = useWeightInput();
  const exercise = exercises.find(ex => String(ex.id) === selectedExerciseId);
  const timed = exercise?.logging_mode === "timed";
  const optionalWeight = timed || exercise?.logging_mode === "bodyweight";
  const edited = React.useRef(false);
  const lastTap = React.useRef(-Infinity);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [previous, setPrevious] = useState([]);
  const [saving, setSaving] = useState(false);
  const [rest, setRest] = useState(() => Number(localStorage.getItem("nextrep_rest_seconds")) || 0);
  const [restEnd, setRestEnd] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [reps, setReps] = useState("");

  useEffect(() => {
    if (!restEnd) return;
    function tick() {
      const seconds = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setRestEnd(null);
    }
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [restEnd]);

  useEffect(() => {
    let current = true;
    edited.current = false;
    lastTap.current = -Infinity;
    const historyKey = "previous:" + sessionId + ":" + selectedExerciseId;
    const history = cached(historyKey) || [];
    setPrevious(history);
    if (selectedExerciseId) {
      Api.request(`/workout-sets/${sessionId}/previous/${selectedExerciseId}`)
        .then(rows => { if (current) { cache(historyKey, rows); setPrevious(rows); } })
        .catch(error => { if (current) showToast(error.message, true); });
    }
    return () => { current = false; };
  }, [sessionId, selectedExerciseId, showToast]);

  // Live AI recommendation for currently selected exercise
  const [liveRec, setLiveRec] = useState(null);

  // Quick-add exercise form state
  const [newExerciseName, setNewExerciseName] = useState("");
  const [newExerciseMuscle, setNewExerciseMuscle] = useState("");

  const fetchSession = async () => {
    setLoadError("");
    setRefreshing(true);
    try {
      const data = await Api.getSession(sessionId);
      cache(path, data);
      setSession(data);
    } catch (err) {
      setLoadError("Could not refresh this workout.");
    } finally { setRefreshing(false); }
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
  }, [selectedExerciseId, base?.total_sets]);

  const group = session?.exercises.find(item => item.exercise_id === Number(selectedExerciseId));
  const nextNumber = 1 + Math.max(0, ...(group?.sets || []).map(item => item.set_number));
  useEffect(() => { setSetNumber(nextNumber); }, [nextNumber, selectedExerciseId]);

  const lastLogged = group?.sets.filter(set => !set.status || set.status === "Pending").at(-1);
  const suggested = previous.find(set => set.set_number === Number(setNumber)) ?? lastLogged;
  const suggestedWeight = suggested?.weight;
  const suggestedMeasure = suggested?.duration_seconds ?? suggested?.reps;
  useEffect(() => {
    edited.current = false;
  }, [sessionId, selectedExerciseId, setNumber]);

  useEffect(() => {
    if (edited.current) return;
    weight.setKg(suggestedWeight);
    setReps(String(suggestedMeasure ?? ""));
  }, [sessionId, selectedExerciseId, setNumber, suggestedWeight, suggestedMeasure]);

  const handleAddSet = async (e) => {
    e.preventDefault();
    if (!session || saving || performance.now() - lastTap.current < 500) return;
    lastTap.current = performance.now();
    edited.current = true;
    setSaving(true);
    try {
      enqueue(path, {
        exercise_id: parseInt(selectedExerciseId, 10),
        set_number: parseInt(setNumber, 10),
        weight: weight.kg,
        [timed ? "duration_seconds" : "reps"]: Number(reps),
      }, exercise.name);
      showToast("Set recorded");
      setSetNumber((prev) => Number(prev) + 1);
      if (rest > 0) {
        setRemaining(rest);
        setRestEnd(Date.now() + rest * 1000);
      }

    } catch (err) {
      showToast(err.message, true);
    }
    finally { setSaving(false); }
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
      <div className="panel-header">
        <button type="button" className="btn-secondary" onClick={onBack}>
          ← Back to Sessions
        </button>
        <WeightSwitch />
      </div>

      {loadError && <p role="alert">{loadError} <button onClick={fetchSession}>Retry</button></p>}
      {session && refreshing && <small role="status">Refreshing workout…</small>}
      {!session ? loadError ? null : (
        <BarbellLoader label="Loading workout sets…" />
      ) : (
        <>
          <div className="session-detail-header">
            <div className="record-actions">
              <div className="session-detail-date">{session.name && <>{session.name} · </>}{formatDate(session.date)}</div>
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
              const sets = [...group.sets].sort((a,b) => a.set_number - b.set_number);
              const timed = sets.every(set => set.duration_seconds != null);
              const best = sets.reduce((max, set) => set.weight > 0 && set.reps > 0 &&
                (!set.status || set.status === "Pending")
                ? Math.max(max, set.weight * (1 + set.reps / 30)) : max, 0);
              return (
                <div key={group.exercise_id} className="exercise-group">
                  <table className="recorded-sets">
                    <caption>{group.exercise_name}</caption>
                    <thead><tr><th scope="col">Set</th><th scope="col">Weight</th>
                      <th scope="col">{timed ? "Duration" : "Reps"}</th>
                      <th scope="col" aria-label="Set actions" /></tr></thead>
                    <tbody>{sets.map(set => <tr className="set-row" key={set.id ?? set.client_id}>
                      <th scope="row">{set.set_number}</th>
                      <td>{set.weight > 0 ? formatWeight(set.weight, unit) : "—"}</td>
                      <td>{set.duration_seconds != null ? set.duration_seconds + " s" : set.reps}</td>
                      <td>{set.status && <small>{set.status}</small>}
                        {set.status && set.status !== "Pending" && <button onClick={() => discard(set.queueId || set.client_id)}>Discard</button>}
                        <DeleteMenu disabled={deleting || !!set.status} label={`set ${set.set_number} of ${group.exercise_name}`}
                          onClick={() => deleteRecord(set, group.exercise_name)}>Delete set</DeleteMenu>
                      </td>
                    </tr>)}</tbody>
                    <tfoot><tr><th scope="row" colSpan="2">Estimated 1-rep max</th>
                      <td colSpan="2">{best ? formatWeight(best, unit) : "N/A"}</td></tr></tfoot>
                  </table>
                </div>
              );
            })
          )}
        </>
      )}

      <div className="card form-card">
        <div className="logging-mode-switch" role="group" aria-label="Logging mode">
          <button type="button" aria-pressed={!tableMode} onClick={() => chooseMode(false)}>Single set</button>
          <button type="button" aria-pressed={tableMode} onClick={() => chooseMode(true)}>Exercise table</button>
        </div>
        <h3>{tableMode ? "Log exercise" : "Log Set"}</h3>
        {liveRec && !timed && <TargetCard recommendation={liveRec} />}

        <div hidden={!tableMode}>
          <ExerciseTable exercises={exercises} session={session} path={path} unit={unit} showToast={showToast} />
        </div>
        <form hidden={tableMode} onSubmit={handleAddSet}>
          <div className="form-group">
            <ExercisePicker exercises={exercises} value={selectedExerciseId} onChange={setSelectedExerciseId} label="Exercise" />
          </div>
          {previous.length > 0 && <p>Last workout · {previous.map(set => setSummary(set, unit)).join(" · ")}</p>}
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="set-number">Set #</label>
              <input
                type="number"
                min="1"
                required
                id="set-number" value={setNumber}
                onChange={(e) => setSetNumber(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="set-weight">{optionalWeight ? `Added weight (${unit}, optional)` : `Weight (${unit})`}</label>
              <input
                type="number"
                id="set-weight"
                step="any" inputMode="decimal"
                min="0"
                required={!optionalWeight}
                value={weight.value}
                onChange={(e) => { edited.current = true; weight.setValue(e.target.value); }}
              />
            </div>
            <div className="form-group">
              <label htmlFor="set-measure">{timed ? "Duration (seconds)" : "Reps"}</label>
              <input
                type="number"
                min="1"
                required
                id="set-measure"
                value={reps}
                onChange={(e) => { edited.current = true; setReps(e.target.value); }}
              />
            </div>
          </div>
          <label className="form-group">Rest after each set
            <select value={rest} onChange={event => {
              const seconds = Number(event.target.value);
              setRest(seconds);
              setRestEnd(null);
              setRemaining(null);
              localStorage.setItem("nextrep_rest_seconds", String(seconds));
            }}>
              <option value={0}>Off</option>
              {[30, 60, 90, 120, 180].map(seconds => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
            </select>
          </label>
          {restEnd && <RestClock seconds={remaining ?? rest} onSkip={() => {
            setRestEnd(null);
            setRemaining(null);
          }} />}
          {remaining === 0 && <p role="status">Rest complete</p>}
          <button type="submit" className="btn-primary" disabled={!session || saving}>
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