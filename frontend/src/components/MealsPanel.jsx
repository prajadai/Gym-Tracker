import { useEffect, useState } from "react";
import { Api } from "../api/client";
import { toDateKey } from "./CalendarWidget";

export default function MealsPanel({ showToast }) {
  const [day, setDay] = useState(() => toDateKey(new Date()));
  const [diary, setDiary] = useState(null);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    setDiary(null);
    Api.request(`/meals/?day=${day}`).then(data => {
      if (current) setDiary(data);
    }).catch(error => { if (current) showToast(error.message, true); });
    return () => { current = false; };
  }, [day, revision, showToast]);

  async function estimate(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const form = input.form;
    input.value = "";
    if (file.size > 8 * 1024 * 1024) {
      showToast("Choose a photo smaller than 8 MB.", true);
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.append("photo", file);
      const result = await Api.request("/meals/estimate", { method: "POST", body });
      form.elements.description.value = result.description;
      form.elements.calories.value = result.calories;
      showToast("Review the meal and calories before saving.");
    } catch (error) { showToast(error.message, true); }
    finally { setBusy(false); }
  }

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const description = fields.get("description").trim();
    if (!description || busy) return;
    setBusy(true);
    try {
      await Api.request(editing ? `/meals/${editing.id}` : "/meals/", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({ day, description, calories: Number(fields.get("calories")) }),
      });
      form.reset();
      setEditing(null);
      setRevision(r => r + 1);
    } catch (error) { showToast(error.message, true); }
    finally { setBusy(false); }
  }
  async function remove(meal) {
    if (busy || !window.confirm(`Delete ${meal.description}?`)) return;
    setBusy(true);
    try {
      await Api.request(`/meals/${meal.id}`, { method: "DELETE" });
      if (editing?.id === meal.id) setEditing(null);
      setRevision(r => r + 1);
    } catch (error) { showToast(error.message, true); }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <h2>Meal diary</h2>
    <label>Day <input type="date" value={day} disabled={busy} onChange={event => {
      if (event.target.value) { setDay(event.target.value); setEditing(null); }
    }} /></label>
    {diary && <div className="card">
      <h3>{diary.total_calories} kcal total</h3>
      {diary.meals.map(meal => <div key={meal.id}>
        <p>{meal.description} · {meal.calories} kcal</p>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => setEditing(meal)}>Edit</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => remove(meal)}>Delete</button>
      </div>)}
    </div>}
    <form className="card" key={editing?.id ?? day} onSubmit={save}>
      <h3>{editing ? "Edit meal" : "Add meal"}</h3>
      <label className="form-group">Choose a meal photo to send to Google Gemini for an estimate
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={estimate} />
      </label>
      <label className="form-group">Take a meal photo for Gemini
        <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={estimate} />
      </label>
      <label className="form-group">Meal <input name="description" required maxLength={300} defaultValue={editing?.description} /></label>
      <label className="form-group">Calories (kcal) <input name="calories" type="number" required min="0" max="20000" defaultValue={editing?.calories} /></label>
      <button className="btn-primary" disabled={busy}>Save meal</button>
      {editing && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>}
    </form>
  </section>;
}
