import { useEffect, useRef, useState } from "react";
import { Api } from "../api/client";
import { toDateKey } from "./CalendarWidget";
import BodyLog from "./BodyLog";
import "../styles/meals.css";

const metrics = { calories: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat" };
const kinds = { meal: "Meal", drink: "Drink", snack: "Snack / small item" };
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
    <div className="food-row">
      {Object.entries(kinds).map(([key, label]) => <button type="button" key={key}
        className="btn-secondary" aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>)}
    </div>
    <input name="description" aria-label="Food and portion" defaultValue={entry.description}
      placeholder={kind === "drink" ? "e.g. 250 ml milk" : "Food and portion"} required pattern=".*\S.*" maxLength={300} />
    <details>
      <summary>Estimate from text or photo</summary>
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
        <small role="status">
          {usage ? `${usage.remaining} of ${usage.limit} estimates left today. ` : "Five estimates per day. "}
          Resets at midnight Nepal time. Manual logging is unlimited.
        </small>
        <button type="button" className="btn-secondary" disabled={usage?.remaining === 0 || photo?.size > 8388608}
          onClick={estimate}>{photo ? "Estimate with photo and text" : "Estimate from text"} · Gemini</button>
      </div>
    </details>
    <NutritionFields values={entry} />
    {components.length > 0 && <aside className="meal-breakdown" aria-live="polite">
      <strong>Largest calorie sources</strong>
      <small>Estimated for this serving</small>
      {components.map(({ name, calories }, index) => <div className="source-row" key={index}>
        <span>{name}</span>
        <strong>{calories} kcal</strong>
      </div>)}
    </aside>}
    <div className="food-row">
      <button className="btn-primary">{entry.id ? "Save changes" : "Log " + (kind === "snack" ? "item" : kind)}</button>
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

export default function MealsPanel({ showToast }) {
  const [day, setDay] = useState(() => toDateKey(new Date()));
  const [diary, setDiary] = useState(null);
  const [revision, setRevision] = useState(0);
  const [entry, setEntry] = useState(empty);
  const [formId, setFormId] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("Diary");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    Api.request("/meals/?day=" + day).then(data => {
      if (current) { setDiary(data); setError(""); }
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
        {["Diary", "Week", "Body"].map(name => <button className="btn-secondary" key={name}
          aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {error && <p role="alert">{error} <button className="food-link" onClick={() => setRevision(r => r + 1)}>Retry</button></p>}
      {!diary && !error && <p>Loading diary…</p>}
      {diary && <>
        <div hidden={tab !== "Diary"}>
          <div className="card food-stack">
            <div className="food-grid">{Object.entries(metrics).map(([key, label]) => {
              const goal = diary.goals?.[key];
              const total = totals(diary.meals, key);
              return <div key={key}><small>{label}</small>
                <div><strong>{total}</strong>{goal != null && " / " + goal} {unit(key)}</div>
                {goal > 0 && total !== "—" && <progress aria-label={label} value={parseFloat(total)} max={goal} />}
              </div>;
            })}</div>
            {diary.meals.some(item => Object.keys(metrics).some(key => item[key] == null)) &&
              <small>— means unlogged. + marks a partial total.</small>}
            <details><summary>Daily goals</summary>
              <form className="food-stack" onSubmit={event => {
                event.preventDefault();
                const form = event.currentTarget;
                save("goals", "PUT", readNutrition(new FormData(form)), "Goals updated",
                  () => { form.closest("details").open = false; });
              }}>
                <NutritionFields goals values={diary.goals} />
                <button className="btn-primary">Save goals</button>
              </form>
            </details>
          </div>
          {!!diary.templates.length && <div className="card food-stack">
            <h3>Templates</h3>
            {diary.templates.map(item => <div className="food-row" key={item.id}>
              <button className="btn-secondary" onClick={() => quickAdd(item)}>+ {item.description} · {item.calories} kcal</button>
              <button className="food-link" onClick={() => {
                if (confirm("Remove template for " + item.description + "?")) save("templates/" + item.id, "DELETE", null, "Template removed");
              }}>Remove</button>
            </div>)}
          </div>}
          {!!recent.length && <div className="food-row quick-food"><small>Log again</small>
            {recent.map(item => <button className="btn-secondary" key={item.id} onClick={() => quickAdd(item)}>
              + {item.description} · {item.calories} kcal
            </button>)}
          </div>}
          <FoodForm key={formId} {...{entry, run, save, reset}} />
          {diary.meals.slice().reverse().map(item => <div className="card food-row" key={item.id}>
            <div className="food-info"><small>{kinds[item.kind]}</small><div><strong>{item.description}</strong> · {item.calories} kcal</div>
              <small>Protein {item.protein ?? "—"} g · Carbs {item.carbs ?? "—"} g · Fat {item.fat ?? "—"} g</small>
            </div>
            <button className="food-link" onClick={() => { setEntry(item); setFormId(id => id + 1); }}>Edit</button>
            <button className="food-link" onClick={() => {
              if (confirm("Delete " + item.description + "?")) save(item.id, "DELETE", null, "Entry deleted", entry.id === item.id ? reset : undefined);
            }}>Delete</button>
          </div>)}
        </div>
        {tab === "Week" && <Week day={day} entries={diary.week} selectDay={selectDay} />}
        {tab === "Body" && <BodyLog day={day} measurements={diary.measurements} save={save} />}
      </>}
    </fieldset>
  </section>;
}
