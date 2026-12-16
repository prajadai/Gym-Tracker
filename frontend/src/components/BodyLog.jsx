import { useWeightInput, useWeightUnit, WeightSwitch, UnitSwitch } from "./WeightUnits";
import { displayWeight } from "../units";
import BodyCalculator from "./BodyCalculator";
import { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";



function Trend({ points, label }) {
  const canvas = useRef(null);
  useEffect(() => {
    const styles = getComputedStyle(canvas.current);
    const color = styles.getPropertyValue("--text-muted");
    const chart = new Chart(canvas.current, {
      type: "line",
      data: { datasets: [{
        label, data: points, borderColor: styles.getPropertyValue("--accent"),
        pointRadius: 3, borderWidth: 2,
      }] },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: items => points[items[0].dataIndex].date } },
        },
        scales: {
          x: { type: "linear", ticks: {
            color, maxTicksLimit: 5, precision: 0,
            callback: value => new Date(value * 86400000).toISOString().slice(5, 10),
          } },
          y: { ticks: { color } },
        },
      },
    });
    return () => chart.destroy();
  }, [points, label]);
  return <div style={{ height: 220 }}><canvas ref={canvas} role="img" aria-label={label + " trend"} /></div>;
}

export default function BodyLog({ day, measurements, save }) {
  const unit = useWeightUnit();
  const [waistUnit, setWaistUnit] = useState(() => localStorage.getItem("nextrep_waist_unit") === "in" ? "in" : "cm");
  const [waistDraft, setWaistDraft] = useState(null);
  const cmPerUnit = waistUnit === "in" ? 2.54 : 1;
  const displayWaist = cm => Number((cm / cmPerUnit).toFixed(2));
  const measurementsByName = { weight_kg: `Weight (${unit})`, waist_cm: `Waist (${waistUnit})` };
  const [metric, setMetric] = useState("weight_kg");
  const current = measurements.find(item => item.day === day);
  const weight = useWeightInput(current?.weight_kg);
  const waistCm = waistDraft ? waistDraft.cm : current?.waist_cm;
  const waistValue = waistDraft?.unit === waistUnit ? waistDraft.value :
    waistCm == null ? "" : displayWaist(waistCm);
  const points = measurements.filter(item => item[metric] != null).map(item => ({
    x: Date.parse(item.day) / 86400000, y: metric === "weight_kg" ? displayWeight(item[metric], unit) : displayWaist(item.waist_cm), date: item.day,
  }));

  function submit(event) {
    event.preventDefault();
    const values = {
      weight_kg: weight.kg,
      waist_cm: waistCm ?? null,
    };
    if (!values.weight_kg && !values.waist_cm) {
      if (!current || !confirm("Clear both measurements for this day?")) return;
    }
    save("measurements/" + day, "PUT", values, "Measurements updated");
  }

  return <div className="card food-stack">
    <h3>Body measurements</h3>
    <form key={JSON.stringify(current)} className="body-fields" onSubmit={submit}>
      <div>
        <div className="unit-heading">
          <label htmlFor="body-weight">Weight</label>
          <WeightSwitch />
        </div>
        <input id="body-weight" name="weight_kg" type="number" inputMode="decimal" min="0.01"
          max={displayWeight(1000, unit)} step="any" value={weight.value}
          onChange={event => weight.setValue(event.target.value)} />
      </div>
      <div>
        <div className="unit-heading">
          <label htmlFor="body-waist">Waist</label>
          <UnitSwitch label="Waist" options={["cm", "in"]} value={waistUnit} onChange={value => {
            localStorage.setItem("nextrep_waist_unit", value);
            setWaistUnit(value);
          }} />
        </div>
        <input id="body-waist" name="waist_cm" type="number" inputMode="decimal" min="0.01"
          max={1000 / cmPerUnit} step="any" value={waistValue} onChange={event => {
            const value = event.target.value;
            setWaistDraft({ unit: waistUnit, value, cm: value === "" ? null : Number(value) * cmPerUnit });
          }} />
      </div>
      <button className="btn-primary">Save measurements</button>
    </form>
    <BodyCalculator latest={measurements.findLast(item => item.weight_kg != null)} />
    <h3>90-day trend</h3>
    <div className="food-row">
      {Object.entries(measurementsByName).map(([key, label]) =>
        <button key={key} className="btn-secondary" aria-pressed={metric === key}
          onClick={() => setMetric(key)}>{label}</button>)}
    </div>
    {points.length > 1 ? <Trend points={points} label={measurementsByName[metric]} /> :
      <small>Log this measurement on two dates to see a line.</small>}
    {!!points.length && <small>Latest · {points.at(-1).date} · {points.at(-1).y} {metric === "weight_kg" ? unit : waistUnit}</small>}
  </div>;
}
