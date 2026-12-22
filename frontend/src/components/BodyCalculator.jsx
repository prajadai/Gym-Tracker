import { useWeightInput, useWeightUnit, WeightSwitch, UnitSwitch } from "./WeightUnits";
import { displayWeight } from "../units";
import { useState } from "react";

// Health Canada adult EER coefficients: intercept, years, centimetres, kilograms.
const equations = {
  Male: {
    Inactive: [753.07, -10.83, 6.50, 14.10],
    "Low active": [581.47, -10.83, 8.30, 14.94],
    Active: [1004.82, -10.83, 6.52, 15.91],
    "Very active": [-517.88, -10.83, 15.61, 19.11],
  },
  Female: {
    Inactive: [584.90, -7.01, 5.72, 11.71],
    "Low active": [575.77, -7.01, 6.60, 12.14],
    Active: [710.25, -7.01, 6.54, 12.34],
    "Very active": [511.83, -7.01, 9.07, 12.56],
  },
};

const youthEquations = {
  Male: {
    Inactive: [-447.51, 3.68, 13.01, 13.15],
    "Low active": [19.12, 3.68, 8.62, 20.28],
    Active: [-388.19, 3.68, 12.66, 20.46],
    "Very active": [-671.75, 3.68, 15.38, 23.25],
  },
  Female: {
    Inactive: [55.59, -22.25, 8.43, 17.07],
    "Low active": [-297.54, -22.25, 12.77, 14.73],
    Active: [-189.55, -22.25, 11.74, 18.34],
    "Very active": [-709.59, -22.25, 18.22, 14.25],
  },
};

function growthAllowance(age, sex) {
  if (age >= 19) return 0;
  if (age >= 14) return 20;
  if (age >= 9) return sex === "Male" ? 25 : 30;
  if (age < 4 && sex === "Male") return 20;
  return 15;
}

export default function BodyCalculator({ latest }) {
  const unit = useWeightUnit();
  const weight = useWeightInput(latest?.weight_kg);
  const [heightUnit, setHeightUnit] = useState("cm");
  const cmPerUnit = { cm: 1, m: 100, in: 2.54 }[heightUnit];
  const [height, setHeight] = useState(null);
  const [feet, setFeet] = useState("");
  const [inches, setInches] = useState("");

  function changeHeightUnit(next) {
    if (next === "ft + in" && height > 0) {
      const total = Number((height / 2.54).toFixed(2));
      setFeet(String(Math.floor(total / 12)));
      setInches(String(Number((total % 12).toFixed(2))));
    } else {
      setFeet("");
      setInches("");
    }
    setHeightUnit(next);
  }

  function updateImperial(ft, inch) {
    setFeet(ft);
    setInches(inch);
    const valid = ft !== "" && Number.isInteger(Number(ft)) && ft >= 0 && inch >= 0 && inch < 12;
    setHeight(valid ? (Number(ft) * 12 + Number(inch)) * 2.54 : null);
  }
  const [age, setAge] = useState("");
  const [sex, setSex] = useState("");
  const [activity, setActivity] = useState("");
  const kg = weight.kg;
  const validSize = kg > 0 && kg <= 1000 && height > 0 && height <= 300;
  const bmi = validSize ? (kg / (height / 100) ** 2).toFixed(1) : "—";
  const youth = age >= 3 && age < 19;
  const coefficients = (youth ? youthEquations : equations)[sex]?.[activity];
  let energy = null;
  if (validSize && coefficients && Number.isInteger(Number(age)) && age >= 3 && age <= 120) {
    const [base, perYear, perCm, perKg] = coefficients;
    energy = Math.round(base + perYear * age + perCm * height + perKg * kg + growthAllowance(age, sex));
  }

  return <details>
    <summary>BMI &amp; maintenance calories</summary>
    <div className="food-stack">
      <small>For ages 3 and older. Estimates exclude pregnancy and breastfeeding.</small>
      {latest && weight.kg === latest.weight_kg && <small>Using weight from {latest.day}</small>}
      <div className="body-fields">
        <div>
          <div className="unit-heading">
            <label htmlFor="calculator-weight">Weight</label>
            <WeightSwitch />
          </div>
          <input id="calculator-weight" type="number" inputMode="decimal" min="0.01"
            max={displayWeight(1000, unit)} step="any" value={weight.value}
            onChange={e => weight.setValue(e.target.value)} />
        </div>
        <div>
          <div className="unit-heading">
            <label htmlFor="calculator-height">Height</label>
            <UnitSwitch label="Height" options={["cm", "m", "in", "ft + in"]}
              value={heightUnit} onChange={changeHeightUnit} />
          </div>
          {heightUnit === "ft + in" ? <div className="height-pair">
            <input id="calculator-height" aria-label="Feet" placeholder="Feet" type="number"
              min="0" max="9" inputMode="numeric" value={feet}
              onChange={e => updateImperial(e.target.value, inches)} />
            <input aria-label="Inches" placeholder="Inches" type="number" min="0" max="11.99"
              step="any" inputMode="decimal" value={inches}
              onChange={e => updateImperial(feet, e.target.value)} />
          </div> : <input id="calculator-height" type="number" inputMode="decimal" min="0.01"
            max={300 / cmPerUnit} step="any"
            value={height == null ? "" : Number((height / cmPerUnit).toFixed(4))}
            onChange={e => setHeight(e.target.value === "" ? null : Number(e.target.value) * cmPerUnit)} />}
        </div>
        <label>Age (years)
          <input type="number" inputMode="numeric" min="3" max="120"
            value={age} onChange={e => setAge(e.target.value)} />
        </label>
        <label>Sex
          <select value={sex} onChange={e => setSex(e.target.value)}>
            <option value="">Choose</option>
            {Object.keys(equations).map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <label>Usual activity, including work and exercise
        <select value={activity} onChange={e => setActivity(e.target.value)}>
          <option value="">Choose activity level</option>
          {Object.keys(equations.Male).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <output className="food-row">
        <strong>BMI {bmi}</strong>
        <strong>{youth ? "Estimated daily needs including growth" : "Estimated maintenance"} {energy > 0 ? energy.toLocaleString() + " kcal/day" : "—"}</strong>
      </output>
      <small>Height and weight give your BMI. The energy estimate also uses age, sex and activity.
        {" "}<a className="food-link" href="https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html" target="_blank" rel="noreferrer">Calculation method</a>
      </small>
    </div>
  </details>;
}
