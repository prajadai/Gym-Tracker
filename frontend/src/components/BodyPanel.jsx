import { useEffect, useState } from "react";
import { Api } from "../api/client";
import { cached, cache } from "../api/outbox";
import { toDateKey } from "./CalendarWidget";
import BodyLog from "./BodyLog";
import "../styles/meals.css";

export default function BodyPanel({showToast}) {
  const [day, setDay] = useState(() => toDateKey(new Date()));
  const [measurements, setMeasurements] = useState(null);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const key = "body:" + day;
    setError("");
    setMeasurements(cached(key) ?? cached("diary:" + day)?.measurements ?? null);
    Api.request("/meals/measurements?day=" + day).then(rows => {
      if (active) { cache(key, rows); setMeasurements(rows); }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [day, revision]);
  async function save(path, method, data, message) {
    setBusy(true);
    try {
      await Api.request("/meals/" + path, {method, body:JSON.stringify(data)});
      refresh(n => n+1);
      showToast(message);
    } catch (err) { showToast(err.message,true); }
    finally { setBusy(false); }
  }
  return <section className="panel nutrition"><fieldset disabled={busy}>
    <div className="food-row"><h2>Body</h2><input type="date" aria-label="Measurement date" value={day}
      onChange={e => { if (e.target.value) setDay(e.target.value); }} /></div>
    {error && <p role="alert">{error} <button onClick={() => refresh(n=>n+1)}>Retry</button></p>}
    {measurements ? <BodyLog key={day} day={day} measurements={measurements} save={save} /> : !error && <p>Loading measurements…</p>}
  </fieldset></section>;
}
