import { workoutToday } from "../workoutDate";
import { useEffect, useState } from "react";
import { Api } from "../api/client";
import { enqueue, pending, discard } from "../api/outbox";
import ExercisePicker from "./ExercisePicker";
import { useWeightUnit } from "./WeightUnits";
import { toKg } from "../units";

const path = "/sessions/commit";
function blankSet(unit, group, exercise = "") {
  return {id: crypto.randomUUID(), group, exercise, unit, weight: "", measure: ""};
}

function blankExercise(unit) {
  const group = crypto.randomUUID();
  return Array.from({length:3}, () => blankSet(unit, group));
}

// Older drafts stored a flat list. Keep their entries and their original order.
function groupedDraft(draft) {
  if (!draft) return null;
  let previous;
  return {...draft, rows:draft.rows.map(row => {
    const group = row.group || (row.exercise && row.exercise === previous?.exercise ? previous.group : row.id);
    previous = {...row, group};
    return previous;
  })};
}

export default function WorkoutDraft({ exercises, onSaved, showToast }) {
  const unit = useWeightUnit();
  const key = "workout-draft:" + Api.owner();
  const [draft, setDraft] = useState(() => groupedDraft(JSON.parse(localStorage.getItem(key))));
  const [queued, setQueued] = useState(() => pending().filter(row => row.path === path));
  function store(next) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setDraft(next);
    } catch { showToast("Device storage is unavailable. Your latest change could not be saved.", true); }
  }
  useEffect(() => {
    function sync(event) {
      setQueued(pending().filter(row => row.path === path));
      if (event.detail?.saved && event.detail.path === path) {
        onSaved();
        showToast("Workout saved");
      }
    }
    window.addEventListener("workout-sync", sync);
    return () => window.removeEventListener("workout-sync", sync);
  }, [onSaved, showToast]);

  function updateRow(id, patch) {
    store({...draft, rows: draft.rows.map(row => row.id === id ? {...row,...patch} : row)});
  }
  function finish(event) {
    event.preventDefault();
    if (draft.date > workoutToday()) return showToast("Choose today or an earlier workout date.", true);
    const numbers = new Map();
    const sets = draft.rows.map(row => {
      const exercise = exercises.find(item => item.id === Number(row.exercise));
      const number = (numbers.get(exercise.id) || 0) + 1;
      numbers.set(exercise.id, number);
      return {exercise_id: exercise.id, set_number: number, weight: toKg(row.weight, row.unit),
        [exercise.logging_mode === "timed" ? "duration_seconds" : "reps"]: Number(row.measure)};
    });
    try {
      enqueue(path, {client_id:draft.id, date:draft.date, name:draft.name.trim() || null,
        notes:draft.notes.trim() || null, sets}, draft);
      store(null);
      showToast("Workout queued for sync");
    } catch { showToast("Could not queue this workout. Your draft is still here.", true); }
  }

  const groups = new Map();
  const counts = new Map();
  const numbers = new Map();
  for (const row of draft?.rows || []) {
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group).push(row);
    const exerciseKey = row.exercise || row.group;
    const number = (counts.get(exerciseKey) || 0) + 1;
    counts.set(exerciseKey, number);
    numbers.set(row.id, number);
  }

  return <div className="workout-draft-area">
    {queued.map(row => <div className="card" key={row.data.client_id}>
      <strong>{row.data.name || "Workout"} · {row.data.date}</strong>
      <p>{row.data.sets.length} sets · {row.error || "Pending sync"}</p>
      {row.error && !draft && <button onClick={() => {
        localStorage.setItem(key, JSON.stringify(row.name));
        setDraft(groupedDraft(row.name));
        discard(row.data.client_id);
      }}>Edit workout</button>}
    </div>)}
    {!draft ? <button className="offline-workout-button" onClick={() => store({id:crypto.randomUUID(),
      date:workoutToday(), name:"", notes:"", rows:blankExercise(unit)})}>Start offline workout</button> :
      <form className="card food-stack" onSubmit={finish}>
        <h3>Workout draft</h3>
        <small>Saved on this device as you type. Finish to sync the whole workout.</small>
        <label>Date <input type="date" required max={workoutToday()} onFocus={e => { e.currentTarget.max = workoutToday(); }} value={draft.date} onChange={e => store({...draft,date:e.target.value})}/></label>
        <label>Workout name <input maxLength={100} value={draft.name} onChange={e => store({...draft,name:e.target.value})}/></label>
        <label>Notes <textarea maxLength={2000} value={draft.notes} onChange={e => store({...draft,notes:e.target.value})}/></label>
        {Array.from(groups, ([group, rows]) => {
          const selected = rows[0].exercise;
          const exercise = exercises.find(item => String(item.id) === selected);
          const measure = exercise?.logging_mode === "timed" ? "Seconds" : "Reps";
          return <fieldset className="exercise-table-form" key={group}>
            <ExercisePicker exercises={exercises} value={selected} label="Exercise name"
              onChange={id => store({...draft, rows:draft.rows.map(row =>
                row.group === group ? {...row, exercise:id} : row)})} />
            <table aria-label={exercise?.name || "Exercise sets"}>
              <thead><tr><th>Set</th><th>Weight</th><th>{measure}</th><th aria-label="Actions" /></tr></thead>
              <tbody>{rows.map(row => {
                const n = numbers.get(row.id);
                return <tr key={row.id}><th scope="row">{n}</th>
                  <td><input aria-label={`Weight for set ${n} (${row.unit})`} placeholder={row.unit}
                    type="number" min="0" step="any" inputMode="decimal" required={exercise?.logging_mode === "weighted"}
                    value={row.weight} onChange={e => updateRow(row.id,{weight:e.target.value})} /></td>
                  <td><input aria-label={measure + " for set " + n} type="number" min="1" required inputMode="numeric"
                    value={row.measure} onChange={e => updateRow(row.id,{measure:e.target.value})} /></td>
                  <td><button type="button" aria-label={"Remove set " + n} onClick={() =>
                    store({...draft,rows:draft.rows.filter(item => item.id !== row.id)})}>×</button></td>
                </tr>;
              })}</tbody>
            </table>
            <button type="button" className="btn-secondary" disabled={draft.rows.length >= 500} onClick={() => {
              const next = [...draft.rows];
              next.splice(next.indexOf(rows.at(-1)) + 1, 0, blankSet(unit,group,selected));
              store({...draft,rows:next});
            }}>Add set</button>
          </fieldset>;
        })}
        <div className="food-row">
          <button type="button" disabled={draft.rows.length > 497} onClick={() => store({...draft,
            rows:[...draft.rows,...blankExercise(unit)]})}>Add exercise</button>
          <button className="btn-primary" disabled={!draft.rows.length || draft.rows.some(row =>
            !exercises.some(ex => String(ex.id) === row.exercise))}>Finish workout</button>
          <button type="button" onClick={() => { if (confirm("Discard this workout draft?")) store(null); }}>Discard draft</button>
        </div>
      </form>}
  </div>;
}
