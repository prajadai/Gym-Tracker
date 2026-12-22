import { useEffect, useState } from "react";
import { Api } from "../api/client";
import { enqueue, pending, discard } from "../api/outbox";
import { toDateKey } from "./CalendarWidget";
import ExercisePicker from "./ExercisePicker";
import { useWeightUnit } from "./WeightUnits";
import { toKg } from "../units";

const path = "/sessions/commit";
function blankSet(unit, exercise = "") {
  return {id: crypto.randomUUID(), exercise, unit, weight: "", measure: "", rpe: ""};
}

export default function WorkoutDraft({ exercises, onSaved, showToast }) {
  const unit = useWeightUnit();
  const key = "workout-draft:" + Api.owner();
  const [draft, setDraft] = useState(() => JSON.parse(localStorage.getItem(key)));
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
    const numbers = new Map();
    const sets = draft.rows.map(row => {
      const exercise = exercises.find(item => item.id === Number(row.exercise));
      const number = (numbers.get(exercise.id) || 0) + 1;
      numbers.set(exercise.id, number);
      return {exercise_id: exercise.id, set_number: number, weight: toKg(row.weight, row.unit),
        [exercise.logging_mode === "timed" ? "duration_seconds" : "reps"]: Number(row.measure),
        rpe: row.rpe ? Number(row.rpe) : null};
    });
    try {
      enqueue(path, {client_id:draft.id, date:draft.date, name:draft.name.trim() || null,
        notes:draft.notes.trim() || null, sets}, draft);
      store(null);
      showToast("Workout queued for sync");
    } catch { showToast("Could not queue this workout. Your draft is still here.", true); }
  }

  return <div className="food-stack">
    {queued.map(row => <div className="card" key={row.data.client_id}>
      <strong>{row.data.name || "Workout"} · {row.data.date}</strong>
      <p>{row.data.sets.length} sets · {row.error || "Pending sync"}</p>
      {row.error && !draft && <button onClick={() => {
        localStorage.setItem(key, JSON.stringify(row.name));
        setDraft(row.name);
        discard(row.data.client_id);
      }}>Edit workout</button>}
    </div>)}
    {!draft ? <button className="btn-secondary" onClick={() => store({id:crypto.randomUUID(),
      date:toDateKey(new Date()), name:"", notes:"", rows:[blankSet(unit)]})}>Start offline workout</button> :
      <form className="card food-stack" onSubmit={finish}>
        <h3>Workout draft</h3>
        <small>Saved on this device as you type. Finish to sync the whole workout.</small>
        <label>Date <input type="date" required value={draft.date} onChange={e => store({...draft,date:e.target.value})}/></label>
        <label>Workout name <input maxLength={100} value={draft.name} onChange={e => store({...draft,name:e.target.value})}/></label>
        <label>Notes <textarea maxLength={2000} value={draft.notes} onChange={e => store({...draft,notes:e.target.value})}/></label>
        {draft.rows.map((row, i) => {
          const exercise = exercises.find(item => String(item.id) === row.exercise);
          return <fieldset key={row.id} className="food-grid">
            <legend>Entry {i+1}</legend>
            <ExercisePicker exercises={exercises} value={row.exercise} label="Exercise"
              onChange={id => updateRow(row.id,{exercise:id})}/>
            <label>Weight ({row.unit}) <input type="number" min="0" step="any" required={exercise?.logging_mode === "weighted"}
              value={row.weight} onChange={e => updateRow(row.id,{weight:e.target.value})}/></label>
            <label>{exercise?.logging_mode === "timed" ? "Seconds" : "Reps"} <input type="number" min="1" required
              value={row.measure} onChange={e => updateRow(row.id,{measure:e.target.value})}/></label>
            <label>RPE (optional) <input type="number" min="1" max="10" step="any"
              value={row.rpe} onChange={e => updateRow(row.id,{rpe:e.target.value})}/></label>
            <button type="button" onClick={() => store({...draft, rows:draft.rows.filter(item => item.id !== row.id)})}>Remove set</button>
          </fieldset>;
        })}
        <div className="food-row">
          <button type="button" disabled={draft.rows.length >= 500} onClick={() => store({...draft,
            rows:[...draft.rows, blankSet(unit, draft.rows.at(-1)?.exercise)]})}>Add set</button>
          <button type="button" disabled={draft.rows.length >= 500} onClick={() => store({...draft,
            rows:[...draft.rows, blankSet(unit)]})}>Add exercise</button>
          <button className="btn-primary" disabled={!draft.rows.length || draft.rows.some(row =>
            !exercises.some(ex => String(ex.id) === row.exercise))}>Finish workout</button>
          <button type="button" onClick={() => { if (confirm("Discard this workout draft?")) store(null); }}>Discard draft</button>
        </div>
      </form>}
  </div>;
}
