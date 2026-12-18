import { formatRationale, formatWeight } from "../units";
import ProgressRing from "./ProgressRing";
import { useWeightUnit } from "./WeightUnits";

const actions = { progress: "Increase", hold: "Hold", deload: "Deload" };

export default function TargetCard({ recommendation }) {
  const unit = useWeightUnit();
  const { exercise_name, status, recommended_weight: target, recommended_reps_range: reps,
    latest_weight: latest, latest_reps, estimated_1rm, rationale } = recommendation;
  const deload = status === "deload";
  const comparable = latest != null && target > 0 && (!deload || latest > 0);
  const delta = comparable ? target - latest : 0;
  const ratio = comparable ? (deload ? target / latest : latest / target) : null;

  return <article className={`recommendation-card status-${status}`}>
    <div className="target-layout">
      <div className="target-copy">
        <div className="target-eyebrow">NextRep target</div>
        <h3>{exercise_name}</h3>
        {target != null && <div className="target-value">
          {formatWeight(target, unit)} {reps && <span>× {reps} reps</span>}
        </div>}
        {latest != null && <div className="target-previous">
          Latest top set · {formatWeight(latest, unit)} × {latest_reps}
        </div>}
        {actions[status] && <span className="rec-badge">
          {actions[status]}
          {comparable && delta !== 0 && " by " + formatWeight(Math.abs(delta), unit)}
        </span>}
      </div>
      {ratio != null && <div className="target-meter">
        <ProgressRing ratio={ratio}>
          <strong>{Math.round(ratio * 100)}%</strong>
          <small>{deload ? "of last load" : "of target"}</small>
        </ProgressRing>
        {estimated_1rm > 0 && <div className="target-max">Est. 1RM · {formatWeight(estimated_1rm, unit)}</div>}
      </div>}
    </div>
    <div className="rec-rationale">{formatRationale(rationale, unit)}</div>
  </article>;
}
