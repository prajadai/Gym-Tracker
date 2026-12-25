import { useEffect, useRef, useState } from "react";
import { Api } from "../api/client";
import { cache, cached, enqueue } from "../api/outbox";
import { displayWeight, toKg } from "../units";
import ExercisePicker from "./ExercisePicker";

const newRow = unit => ({ key:crypto.randomUUID(), weight:"", unit, measure:"" });

export default function ExerciseTable({exercises, session, path, unit, showToast}) {
  const [selected, select] = useState("");
  const [rows, setRows] = useState(() => Array.from({length:3}, () => newRow(unit)));
  const exercise = exercises.find(item => String(item.id) === selected);
  const timed = exercise?.logging_mode === "timed";
  const group = session?.exercises.find(item => item.exercise_id === exercise?.id);
  const first = 1 + Math.max(0, ...(group?.sets || []).map(set => set.set_number));
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, [path]);

  function prefill(history) {
    if (!history?.length) return Array.from({length:3}, () => newRow(unit));
    return history.slice(0, 500).map(set => ({
      key: crypto.randomUUID(), weight: String(set.weight ?? ""), unit: "kg",
      measure: String(set.duration_seconds ?? set.reps ?? ""),
    }));
  }

  async function chooseExercise(id) {
    if (id === selected || !session) return;
    select(id);
    const request = ++revision.current;
    const currentSets = session.exercises.find(item => String(item.exercise_id) === id)?.sets
      .filter(set => !set.status || set.status === "Pending")
      .sort((a,b) => a.set_number - b.set_number);
    if (currentSets?.length) {
      setRows(prefill(currentSets));
      return;
    }
    const key = "previous:" + session.id + ":" + id;
    setRows(prefill(cached(key)));
    try {
      const history = await Api.request(path + "/previous/" + id);
      if (request === revision.current) {
        cache(key, history);
        setRows(prefill(history));
      }
    } catch {
      // Keep cached or blank rows available while offline.
    }
  }

  function update(key, patch) {
    revision.current++;
    setRows(current => current.map(row => row.key === key ? {...row,...patch} : row));
  }
  function save(event) {
    event.preventDefault();
    if (!exercise || !session) return;
    try {
      const sets = rows.map((row,index) => ({
        client_id:crypto.randomUUID(), exercise_id:exercise.id, set_number:first + index,
        weight:row.weight === "" ? null : toKg(row.weight,row.unit),
        [timed ? "duration_seconds" : "reps"]:Number(row.measure),
      }));
      enqueue(path + "/batch", {sets}, exercise.name);
      revision.current++;
      select("");
      setRows(Array.from({length:3}, () => newRow(unit)));
      showToast(exercise.name + " recorded · " + sets.length + " sets");
    } catch (error) { showToast(error.message,true); }
  }
  return <form className="exercise-table-form" onSubmit={save}>
    <ExercisePicker exercises={exercises} value={selected} onChange={chooseExercise} label="Exercise name" />
    <table><thead><tr><th>Set</th><th>Weight ({unit})</th><th>{timed ? "Seconds" : "Reps"}</th><th aria-label="Actions" /></tr></thead>
      <tbody>{rows.map((row,index) => {
        const number = first + index;
        const weight = row.unit === unit || row.weight === "" ? row.weight : displayWeight(toKg(row.weight,row.unit),unit);
        return <tr key={row.key}><th scope="row">{number}</th>
          <td><input aria-label={"Weight for set " + number} required={exercise?.logging_mode === "weighted"}
            type="number" step="any" inputMode="decimal" min="0" value={weight}
            onChange={event => update(row.key,{weight:event.target.value,unit})} /></td>
          <td><input aria-label={(timed ? "Seconds" : "Reps") + " for set " + number}
            required type="number" min="1" inputMode="numeric" value={row.measure}
            onChange={event => update(row.key,{measure:event.target.value})} /></td>
          <td><button type="button" disabled={rows.length === 1} aria-label={"Remove set " + number}
            onClick={() => { revision.current++; setRows(current => current.filter(item => item.key !== row.key)); }}>×</button></td></tr>;
      })}</tbody></table>
    <div className="food-row">
      <button type="button" className="btn-secondary" disabled={rows.length >= 500}
        onClick={() => { revision.current++; setRows(current => [...current,newRow(unit)]); }}>Add row</button>
      <button className="btn-primary" disabled={!exercise || !session}>Save exercise</button>
    </div>
  </form>;
}
