import { formatWeight } from "../units";

export function setSummary(set, unit) {
  const result = set.duration_seconds != null ? `${set.duration_seconds} s` : `${set.reps} reps`;
  return set.weight ? `${formatWeight(set.weight, unit)} × ${result}` : result;
}
