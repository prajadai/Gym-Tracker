import { Api } from "./client";

const prefix = () => "nextrep:" + Api.owner() + ":";
export function cached(key) {
  try { return JSON.parse(localStorage.getItem(prefix() + key)); } catch { return null; }
}
export function cache(key, data) {
  try { localStorage.setItem(prefix() + key, JSON.stringify(data)); } catch { /* Storage may be full. */ }
}
export function pending() {
  const start = prefix() + "write:";
  return Object.keys(localStorage).filter(key => key.startsWith(start))
    .map(key => JSON.parse(localStorage.getItem(key))).filter(Boolean)
    .sort((a,b) => a.created - b.created);
}
function changed(detail) {
  window.dispatchEvent(new CustomEvent("workout-sync", {detail}));
}
export function enqueue(path, data, name) {
  const started = performance.now();
  const client_id = data.client_id || crypto.randomUUID();
  const row = {path, data: {...data, client_id}, name, created: Date.now()};
  localStorage.setItem(prefix() + "write:" + client_id, JSON.stringify(row));
  changed();
  if (document.visibilityState === "visible") {
    const kind = path === "/meals/" ? "meal" : path === "/sessions/commit" ? "workout" : "set";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      performance.measure("nextrep.log." + kind, {start: started, end: performance.now()});
    }));
  }
  void flush();
}
let running = false;
export async function flush() {
  if (running || !Api.owner() || !navigator.onLine) return;
  running = true;
  const owner = Api.owner();
  try {
    for (const row of pending()) {
      if (owner !== Api.owner()) break;
      if (row.error) continue;
      const key = prefix() + "write:" + row.data.client_id;
      try {
        const sent = performance.now();
        const saved = await Api.request(row.path, {method:"POST", headers: {"X-Queue-Age-Seconds": String(Math.max(0, Math.floor((Date.now()-row.created)/1000)))}, body:JSON.stringify(row.data)});
        performance.measure(row.path === "/meals/" ? "nextrep.meal.confirmed" : "nextrep.workout.confirmed", {start:sent, end:performance.now()});
        if (row.path !== "/meals/") {
          const elapsed = Math.max(0, Date.now() - row.created);
          performance.measure("nextrep.workout.enqueue-to-confirm", {start: 0, duration: elapsed});
        }
        if (owner === Api.owner()) {
          if (row.path.startsWith("/workout-sets/")) {
            const path = row.path.replace(/\/batch$/, "");
            const sets = Array.isArray(saved) ? saved : [saved];
            cache(path, sets.reduce((session,set) => appendSet(session, set, row.name), cached(path)));
          } else if (row.path === "/meals/") {
            const dayKey = "diary:" + saved.day;
            const day = cached(dayKey);
            if (day) cache(dayKey, addMeal(day, saved));
          }
        }
        localStorage.removeItem(key);
        if (owner === Api.owner()) changed({...row, saved});
      } catch (e) {
        if (![404,409,422].includes(e.status)) break;
        if (owner !== Api.owner() || !localStorage.getItem(key)) break;
        localStorage.setItem(key, JSON.stringify({...row, error:e.message}));
        changed();
      }
    }
  } finally { running = false; }
}
export function discard(id) {
  localStorage.removeItem(prefix() + "write:" + id);
  changed();
}
export function appendSet(session, row, name) {
  if (!session || session.exercises.some(g => g.sets.some(s => s.client_id && s.client_id === row.client_id))) return session;
  const groups = [...session.exercises];
  const index = groups.findIndex(g => g.exercise_id === row.exercise_id);
  const group = groups[index] || {exercise_id:row.exercise_id, exercise_name:name, sets:[]};
  groups[index < 0 ? groups.length : index] = {...group, sets:[...group.sets,row]};
  return {...session, exercises:groups, total_sets:session.total_sets+1, total_exercises:groups.length};
}

export function addMeal(day, meal) {
  if (!day || day.meals.some(item => item.client_id && item.client_id === meal.client_id)) return day;
  return {...day, meals:[...day.meals, meal], week:[...day.week, meal],
    recent:[meal,...day.recent].slice(0,40), total_calories:day.total_calories + meal.calories};
}
