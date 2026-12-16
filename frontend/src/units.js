const kgPerPound = 0.45359237;

export function toKg(value, unit) {
  return unit === "lb" ? Number(value) * kgPerPound : Number(value);
}

export function displayWeight(kg, unit) {
  const value = unit === "lb" ? kg / kgPerPound : kg;
  return Number(value.toFixed(2));
}

export function formatWeight(kg, unit) {
  return displayWeight(kg, unit) + " " + unit;
}

export function formatRationale(text, unit) {
  return text?.replace(/(\d+(?:\.\d+)?)\s*kg\b/g, (_, value) => formatWeight(Number(value), unit));
}
