import ProgressRing from "./ProgressRing";
import DeleteMenu from "./DeleteMenu";
import { useEffect, useRef, useState } from "react";
import { Api } from "../api/client";
import { toDateKey } from "./CalendarWidget";

import "../styles/meals.css";

const metrics = { calories: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat" };
const kinds = { meal: "Meal", drink: "Drink", snack: "Snack" };
const empty = { description: "", kind: "meal" };
const unit = key => key === "calories" ? "kcal" : "g";

function totals(entries, key) {
  const known = entries.map(entry => entry[key]).filter(value => value != null);
  if (entries.length && !known.length) return "—";
  const sum = known.reduce((total, value) => total + value, 0);
  return String(Math.round(sum * 10) / 10) + (known.length < entries.length ? "+" : "");
}

function NutritionFields({ goals = false, values }) {
  return <div className="food-grid">
    {Object.entries(metrics).map(([key, title]) => (
      <label key={key}>{title} ({unit(key)})
        <input name={key} type="number" inputMode={key === "calories" ? "numeric" : "decimal"}
          min={goals && key === "calories" ? 1 : 0} max={key === "calories" ? 20000 : 5000}
          step={key === "calories" ? 1 : "any"} required={!goals && key === "calories"}
          placeholder={goals ? "No goal" : "—"} defaultValue={values?.[key] ?? ""} />
      </label>
    ))}
  </div>;
}

function readNutrition(fields) {
  return Object.fromEntries(Object.keys(metrics).map(key => [
    key, fields.get(key) === "" ? null : Number(fields.get(key)),
  ]));
}

function DailyNutrition({ diary, save }) {
  const [editing, setEditing] = useState(false);
  const { meals, goals, total_calories: calories } = diary;
  const target = goals?.calories;
  const difference = target - calories;
  const partial = meals.some(item => Object.keys(metrics).some(key => item[key] == null));

  function updateGoals(event) {
    event.preventDefault();
    save("goals", "PUT", readNutrition(new FormData(event.currentTarget)), "Goals updated",
      () => setEditing(false));
  }

  return <section className="card food-stack">
    <div className="diary-heading">
      <h3>Daily nutrition</h3>
      <button type="button" className="food-link" aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {editing ? "Cancel" : goals ? "Edit goals" : "Set goals"}
      </button>
    </div>
    {editing && <form className="food-stack goal-editor" onSubmit={updateGoals}>
      <NutritionFields goals values={goals} />
      <button className="btn-primary">Save goals</button>
    </form>}
    <div className="nutrition-summary">
      <div className="calorie-meter">
        <ProgressRing ratio={target ? calories / target : null}>
          <strong>{calories.toLocaleString()}</strong>
          <small>{target ? "of " + target.toLocaleString() + " kcal" : "kcal logged"}</small>
        </ProgressRing>
        {target && <span>{Math.abs(difference).toLocaleString()} kcal {difference < 0 ? "over goal" : "remaining"}</span>}
      </div>
      <div className="macro-list">
        {["protein", "carbs", "fat"].map(key => {
          const goal = goals?.[key];
          const total = totals(meals, key);
          const ratio = goal > 0 && total !== "—" ? Math.min(1, parseFloat(total) / goal) : 0;
          return <div key={key} className={"macro " + key}>
            <div className="diary-heading">
              <span>{metrics[key]}</span>
              <span><strong>{total}</strong>{goal != null && " / " + goal} g</span>
            </div>
            {goal > 0 && <div className="macro-track"><div style={{ width: ratio * 100 + "%" }} /></div>}
          </div>;
        })}
      </div>
    </div>
    {partial && <small>— means unlogged. + marks a partial total.</small>}
  </section>;
}

function FoodForm({ entry, run, save, reset }) {
  const [usage, setUsage] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let timer;
    async function refresh() {
      try {
        const data = await Api.request("/meals/estimate-usage");
        if (!active) return;
        setUsage(data);
        clearTimeout(timer);
        timer = setTimeout(refresh, Math.max(60000, Date.parse(data.resets_at) - Date.now() + 1000));
      } catch {
        if (active) setUsage(null);
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt]);
  const [aiMode, setAiMode] = useState(false);
  const [kind, setKind] = useState(entry.kind);
  const [components, setComponents] = useState([]);
  const [photo, setPhoto] = useState(null);
  const form = useRef(null);
  const camera = useRef(null);
  const picker = useRef(null);

  function choosePhoto(event) {
    const file = event.target.files[0];
    if (file) setPhoto(file);
    event.target.value = "";
  }

  useEffect(() => {
    if (entry.id) form.current.scrollIntoView({ block: "nearest" });
  }, [entry]);

  function estimate() {
    const body = new FormData();
    const description = form.current.elements.description;
    const notes = [description.value.trim(), form.current.elements.notes.value.trim()].filter(Boolean);
    if (!photo && !notes.length) {
      description.focus();
      return;
    }
    setComponents([]);
    if (photo) body.append("photo", photo);
    body.append("notes", notes.join("\n"));
    run(async () => {
      const result = await Api.request("/meals/estimate", { method: "POST", body })
        .finally(() => setAttempt(value => value + 1));
      setComponents(result.components ?? []);
      for (const key of ["description", ...Object.keys(metrics)]) {
        form.current.elements[key].value = result[key] ?? "";
      }
    }, "Review the estimate before saving.");
  }

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const template = event.nativeEvent.submitter?.value === "template";
    const data = { description: fields.get("description").trim(), kind, ...readNutrition(fields) };
    if (template) save("templates", "POST", data, "Template saved");
    else save(entry.id || "", entry.id ? "PUT" : "POST", data, entry.id ? "Entry updated" : "Entry logged", reset);
  }

  return <form ref={form} className="card food-stack" onSubmit={submit} onChange={() => setComponents([])}>
    <div className="diary-heading">
      <h3>{entry.id ? "Edit entry" : "Add food"}</h3>
      <div className="diary-tabs" role="group" aria-label="Logging method">
        <button type="button" aria-pressed={!aiMode} onClick={() => setAiMode(false)}>Manual</button>
        <button type="button" aria-pressed={aiMode} onClick={() => setAiMode(true)}>AI estimate</button>
      </div>
    </div>
    <div className="diary-tabs food-kinds" role="group" aria-label="Entry type">
      {Object.entries(kinds).map(([key, label]) => <button type="button" key={key}
        aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>)}
    </div>
    <label>Food and portion
      <input name="description" aria-label="Food and portion" defaultValue={entry.description}
        placeholder={kind === "drink" ? "e.g. 250 ml milk" : "e.g. Oats with milk and banana"} required pattern=".*\S.*" maxLength={300} />
    </label>
    <div hidden={!aiMode}>
      <div className="food-stack ai-options">
        <details>
          <summary>Add a photo or extra ingredients</summary>
          <div className="food-stack">
            <div className="food-row">
              <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
              <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={choosePhoto} />
              <button type="button" className="btn-secondary" onClick={() => picker.current.click()}>Choose photo</button>
              <button type="button" className="btn-secondary" onClick={() => camera.current.click()}>Take photo</button>
              {photo && <button type="button" className="food-link" onClick={() => { setPhoto(null); setComponents([]); }}>
                Remove {photo.name}
              </button>}
            </div>
            <label>Additional foods or portion details
              <input name="notes" maxLength={600} placeholder="Also 1 tsp oil and a cup of tea" />
            </label>
            {photo?.size > 8388608 && <small>Choose a photo up to 8 MB.</small>}
          </div>
        </details>
        <small role="status">
          {usage ? `${usage.remaining} of ${usage.limit} estimates left today. ` : "Five estimates per day. "}
          Resets at midnight Nepal time. Manual logging is unlimited.
        </small>
        <button type="button" className="btn-secondary" disabled={usage?.remaining === 0 || photo?.size > 8388608}
          onClick={estimate}>{photo ? "Estimate with photo and text" : "Estimate from text"} · Gemini</button>
      </div>
    </div>
    <NutritionFields values={entry} />
    {components.length > 0 && <aside className="meal-breakdown" aria-live="polite">
      <strong>Largest calorie sources</strong>
      <small>Estimated for this serving</small>
      {components.map(({ name, calories }, index) => <div className="source-row" key={index}>
        <span>{name}</span>
        <strong>{calories} kcal</strong>
      </div>)}
    </aside>}
    <div className="food-row food-actions">
      <button className="btn-primary">{entry.id ? "Save changes" : "Log " + kind}</button>
      <button className="btn-secondary" value="template">Save as template</button>
      {entry.id && <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>}
    </div>
  </form>;
}

function Week({ day, entries, selectDay }) {
  const monday = new Date(day + "T12:00:00");
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + i);
    return toDateKey(date);
  });
  return <div className="card food-stack">
    <h3>Weekly summary</h3>
    <small>{days[0]} – {days[6]} · {new Set(entries.map(item => item.day)).size} days logged</small>
    <table>
      <thead><tr><th>Day</th><th>kcal</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead>
      <tbody>{[...days, "Total"].map(date => {
        const items = date === "Total" ? entries : entries.filter(item => item.day === date);
        return <tr key={date}><th>{date === "Total" ? date :
          <button className="food-link" onClick={() => selectDay(date)}>
            {new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short" })}
          </button>}</th>
          {Object.keys(metrics).map(key => <td key={key}>{items.length ? totals(items, key) : "—"}</td>)}
        </tr>;
      })}</tbody>
    </table>
    <small>Macros in grams. A dash means unlogged. + marks a partial total.</small>
  </div>;
}

import { addMeal, cached, cache, discard, enqueue, pending } from "../api/outbox";

export default function MealsPanel({ showToast }) {
  const [day, setDay] = useState(() => toDateKey(new Date()));
  const key = "diary:" + day;
  const [base, setDiary] = useState(() => cached(key));
  const [, redraw] = useState(0);
  const diary = pending().filter(row => row.path === "/meals/" && row.data.day === day)
    .reduce((result, row) => addMeal(result, {...row.data, id:row.data.client_id, status:row.error || "Pending"}), base);
  useEffect(() => {
    const update = () => { setDiary(cached(key)); redraw(n => n+1); };
    update();
    window.addEventListener("workout-sync", update);
    window.addEventListener("storage", update);
    return () => { window.removeEventListener("workout-sync", update); window.removeEventListener("storage", update); };
  }, [key]);
  const [revision, setRevision] = useState(0);
  const [entry, setEntry] = useState(empty);
  const [formId, setFormId] = useState(0);
  const [busy, setBusy] = useState(false);
  const tabKey = "diary-view:" + Api.owner();
  const [tab, setTab] = useState(() => sessionStorage.getItem(tabKey) === "Week" ? "Week" : "Diary");
  useEffect(() => { sessionStorage.setItem(tabKey, tab); }, [tabKey, tab]);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    Api.request("/meals/?day=" + day).then(data => {
      if (current) { cache(key, data); setDiary(data); setError(""); }
    }).catch(err => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [day, revision]);

  async function run(action, message) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      showToast(message);
    } catch (err) { showToast(err.message, true); }
    finally { setBusy(false); }
  }

  function reset() {
    setEntry(empty);
    setFormId(value => value + 1);
  }

  function selectDay(date, destination = "Diary") {
    if (!date) return;
    if (date !== day) {
      reset();
      setDiary(null);
      setDay(date);
    }
    setTab(destination);
  }

  function save(path, method, data, message, after) {
    run(async () => {
      const body = data && JSON.stringify(path === "" || typeof path === "number" ? { ...data, day } : data);
      if (path === "" && method === "POST") { enqueue("/meals/", {...data, day}); after?.(); return; }
      await Api.request("/meals/" + path, { method, body });
      after?.();
      setRevision(value => value + 1);
    }, message);
  }

  function quickAdd(item) {
    const { description, kind, calories, protein, carbs, fat } = item;
    save("", "POST", { description, kind, calories, protein, carbs, fat }, description + " logged");
  }

  const recent = diary?.recent.filter((item, index, list) =>
    list.findIndex(other => item.description === other.description && item.kind === other.kind) === index
  ).slice(0, 5);

  return <section className="panel nutrition">
    <fieldset disabled={busy} aria-busy={busy}>
      <div className="food-row">
        <h2>Meal diary</h2>
        <input type="date" aria-label="Diary day" value={day} onChange={event => selectDay(event.target.value, tab)} />
        <div className="diary-tabs" role="group" aria-label="Diary view">
        {["Diary", "Week"].map(name => <button type="button" key={name}
          aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
        </div>
      </div>
      {error && <p role="alert">{error} <button className="food-link" onClick={() => setRevision(r => r + 1)}>Retry</button></p>}
      {!diary && !error && <p>Loading diary…</p>}
      {diary && <>
        <div hidden={tab !== "Diary"}>
          <DailyNutrition diary={diary} save={save} />
          {(diary.templates.length > 0 || recent.length > 0) && <details className="card quick-add">
            <summary>Quick add · templates &amp; recent meals</summary>
            {diary.templates.length > 0 && <h4>Templates</h4>}
            {diary.templates.map(item => <div className="food-row" key={item.id}>
              <button className="btn-secondary" onClick={() => quickAdd(item)}>+ {item.description} · {item.calories} kcal</button>
              <button className="food-link" onClick={() => {
                if (confirm("Remove template for " + item.description + "?")) save("templates/" + item.id, "DELETE", null, "Template removed");
              }}>Remove</button>
            </div>)}
            {recent.length > 0 && <h4>Recent</h4>}
            <div className="food-row">
              {recent.map(item => <button className="btn-secondary" key={item.id} onClick={() => quickAdd(item)}>
                + {item.description} · {item.calories} kcal
              </button>)}
            </div>
          </details>}
          <FoodForm key={formId} {...{entry, run, save, reset}} />
          <section className="card meal-log">
            <div className="diary-heading">
              <h3>Logged meals</h3>
              <small>{diary.total_calories.toLocaleString()} kcal</small>
            </div>
            {!diary.meals.length && <p>No entries for this date.</p>}
            {diary.meals.slice().reverse().map(item => <div className="meal-row" key={item.id}>
              <div className="food-info">
                <small>{kinds[item.kind]}</small>
                <strong>{item.description}</strong>
              </div>
              <strong>{item.calories} kcal</strong>
              {item.status && <small>{item.status}</small>}
              {item.status && item.status !== "Pending" && <button onClick={() => discard(item.client_id)}>Discard</button>}
              <DeleteMenu disabled={!!item.status} label={item.description} onEdit={() => { setEntry(item); setFormId(id => id + 1); }}
                onClick={() => {
                  if (confirm("Delete " + item.description + "?")) save(item.id, "DELETE", null, "Entry deleted", entry.id === item.id ? reset : undefined);
                }}>Delete</DeleteMenu>
              <small className="logged-macros">
                {["protein", "carbs", "fat"].map(key =>
                  <span key={key} className={key}>{metrics[key]} {item[key] ?? "—"} g</span>)}
              </small>
            </div>)}
          </section>
        </div>
        {tab === "Week" && <Week day={day} entries={diary.week} selectDay={selectDay} />}
      </>}
    </fieldset>
  </section>;
}
