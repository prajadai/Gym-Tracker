import { createContext, useContext, useState } from "react";
import { displayWeight, toKg } from "../units";

const WeightContext = createContext(null);
const preference = "nextrep_weight_unit";

export function WeightProvider({ children }) {
  const [unit, setUnit] = useState(() => localStorage.getItem(preference) === "lb" ? "lb" : "kg");
  function changeUnit(value) {
    localStorage.setItem(preference, value);
    setUnit(value);
  }
  return <WeightContext.Provider value={{ unit, changeUnit }}>{children}</WeightContext.Provider>;
}

export function useWeightUnit() {
  return useContext(WeightContext).unit;
}

// Retain the original input across switches so display rounding never changes the saved load.
export function useWeightInput(initialKg = null) {
  const unit = useWeightUnit();
  const [draft, setDraft] = useState(null);
  const kg = draft ? draft.value === "" ? null : toKg(draft.value, draft.unit) : initialKg;
  const value = draft?.unit === unit ? draft.value : kg == null ? "" : displayWeight(kg, unit);
  return { kg, value, setKg: kg => setDraft({value: String(kg ?? ""), unit:"kg"}), setValue: value => setDraft({ value, unit }) };
}

export function WeightSwitch() {
  const { unit, changeUnit } = useContext(WeightContext);
  return <UnitSwitch label="Weight" options={["kg", "lbs"]} value={unit === "lb" ? "lbs" : unit}
    onChange={value => changeUnit(value === "lbs" ? "lb" : value)} />;
}

export function UnitSwitch({ label, options, value, onChange }) {
  return <div className="weight-switch" role="group" aria-label={label + " unit"}>
    {options.map(option => <button key={option} type="button" aria-pressed={value === option}
      onClick={() => onChange(option)}>{option}</button>)}
  </div>;
}
