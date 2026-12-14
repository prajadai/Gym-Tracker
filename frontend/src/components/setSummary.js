export function setSummary(set) {
  const result = set.duration_seconds != null ? `${set.duration_seconds} s` : `${set.reps} reps`;
  return set.weight ? `${set.weight} kg × ${result}` : result;
}
