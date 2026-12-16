import { useWeightUnit } from "./WeightUnits";
import { formatWeight } from "../units";
import { setSummary } from "./setSummary";
import DeleteMenu from "./DeleteMenu";
import { useEffect, useState } from "react";
import { Api } from "../api/client";
import { formatDate } from "./SessionsPanel";
import ExercisePicker from "./ExercisePicker";

function useAdminData(path, revision) {
  const [result, setResult] = useState({});
  useEffect(() => {
    if (!path) return;
    let active = true;
    Api.request(path).then(
      (data) => { if (active) setResult({ path, data }); },
      (error) => { if (active) setResult({ path, error: error.message }); },
    );
    return () => { active = false; };
  }, [path, revision]);
  return result.path === path ? result : {};
}

export default function AdminPanel({ exercises, onRecordsChanged }) {
  const unit = useWeightUnit();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const overview = useAdminData("/admin/overview", revision);
  const users = useAdminData("/admin/users", revision);
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [exerciseId, setExerciseId] = useState("");
  const userPath = userId ? `/admin/users/${userId}` : "";
  const sessions = useAdminData(userPath && `${userPath}/sessions`, revision);
  const workout = useAdminData(userPath && sessionId && `${userPath}/sessions/${sessionId}`, revision);
  const progress = useAdminData(userPath && exerciseId && `${userPath}/progress/${exerciseId}`, revision);

  const canManage = overview.data?.can_manage_records;
  const user = users.data?.find((item) => String(item.id) === userId);

  async function remove(path, confirmation, clearSelection) {
    if (busy || !window.confirm(confirmation)) return;
    setBusy(true);
    try {
      await Api.request("/admin/" + path, { method: "DELETE" });
      clearSelection?.();
      setRevision((value) => value + 1);
      await onRecordsChanged();
      setMessage("Deletion complete.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Admin analytics</h2>
      <div className="session-summary-stats">
        {overview.data && [
          ["Users", overview.data.users], ["Workouts", overview.data.sessions],
          ["Sets", overview.data.sets], ["Catalog exercises", overview.data.exercises],
          ["Total volume", formatWeight(overview.data.volume, unit)],
        ].map(([label, value]) => (
          <div className="stat-block" key={label}>
            <div className="stat-value">{value}</div><div className="stat-label">{label}</div>
          </div>
        ))}
      </div>
      {[overview, users, sessions, workout, progress].map((result, index) =>
        result.error && <p key={index} role="alert">{result.error}</p>
      )}
      <div className="card">
        <label htmlFor="admin-search">Search by username</label>
        <input type="search" id="admin-search" placeholder="Filter users" value={query}
          onChange={event => {
            setQuery(event.target.value);
            setUserId("");
            setSessionId("");
            setExerciseId("");
          }} />
        <div className="record-actions">
        <select aria-label="Username" id="admin-user" value={userId} onChange={(event) => {
          setUserId(event.target.value);
          setSessionId("");
          setExerciseId("");
        }}>
          <option value="">Select a user</option>
          {users.data?.filter(item => item.username.toLowerCase().includes(query.trim().toLowerCase())).map((user) => (
            <option key={user.id} value={user.id}>{user.username}{user.is_admin ? " (admin)" : ""}</option>
          ))}
        </select>
        {canManage && user && !user.is_superadmin && (
          <DeleteMenu label={user.username} disabled={busy} onClick={() =>
            remove(`users/${userId}`, `Permanently delete ${user.username} and all their workouts, sets and progress history?`,
              () => { setUserId(""); setSessionId(""); setExerciseId(""); })}>Delete user</DeleteMenu>
        )}
        </div>
        {userId && (
          <>
            <label htmlFor="admin-workout">Workout</label>
            <div className="record-actions">
            <select id="admin-workout" value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
              <option value="">{sessions.data?.length === 0 ? "No workouts" : "Select a workout"}</option>
              {sessions.data?.map((session) => (
                <option key={session.id} value={session.id}>
                  {formatDate(session.date)} · #{session.id}{session.notes ? ` · ${session.notes}` : ""}
                </option>
              ))}
            </select>
            {workout.data && canManage && <DeleteMenu label={`workout #${sessionId}`} disabled={busy}
                  onClick={() => remove(`sessions/${sessionId}`,
                    `Delete workout #${sessionId} on ${formatDate(workout.data.date)} and all its sets?`,
                    () => setSessionId(""))}>Delete workout</DeleteMenu>}
            </div>
            {workout.data && (
              <>
                {workout.data.notes && <p>{workout.data.notes}</p>}
                {workout.data.total_sets === 0 && <p>No sets logged.</p>}
                {workout.data.exercises.map((group) => (
                  <div className="exercise-group" key={group.exercise_id}>
                    <div className="record-actions">
                    <h3>{group.exercise_name}{group.muscle_group ? ` · ${group.muscle_group}` : ""}</h3>
                    {canManage && <DeleteMenu label={group.exercise_name} disabled={busy}
                      onClick={() => remove(`sessions/${sessionId}/exercises/${group.exercise_id}`,
                        `Remove all ${group.exercise_name} sets from workout #${sessionId}?`)}>
                      Remove from workout</DeleteMenu>}
                    </div>
                    {group.sets.map((set) => (
                      <div className="set-row" key={set.id}>
                        Set {set.set_number} · {setSummary(set, unit)}
                        {set.rpe != null && ` · RPE ${set.rpe}`}
                        {canManage && <DeleteMenu label={`set ${set.set_number} of ${group.exercise_name}`} disabled={busy}
                          onClick={() => remove(`workout-sets/${set.id}`,
                            `Delete set ${set.set_number} of ${group.exercise_name} from workout #${sessionId}?`)}>
                          Delete set</DeleteMenu>}
                      </div>
                    ))}
                  </div>
                ))}
              </>
            )}
            <h3>Exercise progress</h3>
            <ExercisePicker key={userId} exercises={exercises} value={exerciseId}
              onChange={setExerciseId} label="Exercise" />
            {progress.data && (progress.data.history.length ? (
              <>
                <p>Personal best {formatWeight(progress.data.personal_best_weight, unit)}</p>
                <ul>
                  {progress.data.history.map((point) => (
                    <li key={point.session_id}>{formatDate(point.date)} · {formatWeight(point.max_weight, unit)} top set · {formatWeight(point.total_volume, unit)} volume · {point.total_sets} sets</li>
                  ))}
                </ul>
              </>
            ) : <p>No sets logged for this exercise.</p>)}
          </>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
