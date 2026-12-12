from pathlib import Path
import joblib

from app.config import settings
from app.schemas.analytics import ExerciseRecommendationResponse


def _round_to_step(value: float, step: float = 2.5) -> float:
    return round(round(value / step) * step, 1)


def _load_ml_model():
    model_path = Path(settings.ML_MODEL_PATH)
    if not model_path.is_file():
        return None
    try:
        return joblib.load(model_path)
    except Exception:
        return None


def _extract_features(session_metrics: list[dict]) -> list[float]:
    latest = session_metrics[-1]
    prev = session_metrics[-2]
    recent_rpes = [m["avg_rpe"] for m in session_metrics[-3:] if m.get("avg_rpe") is not None]
    recent_avg_rpe = sum(recent_rpes) / len(recent_rpes) if recent_rpes else 7.5
    best_e1rm = max(float(m["best_e1rm"]) for m in session_metrics)

    return [
        float(len(session_metrics)),
        float(latest["max_weight"]),
        float(prev["max_weight"]),
        float(latest["max_weight"]) - float(prev["max_weight"]),
        float(latest.get("total_volume") or 0.0),
        float(prev.get("total_volume") or 0.0),
        float(best_e1rm),
        float(latest.get("avg_rpe") if latest.get("avg_rpe") is not None else 7.5),
        float(recent_avg_rpe),
    ]


def _predict_with_ml(
    exercise_id: int,
    exercise_name: str,
    session_metrics: list[dict],
) -> ExerciseRecommendationResponse | None:
    if len(session_metrics) < settings.ML_MIN_SESSIONS:
        return None

    model = _load_ml_model()
    if model is None:
        return None

    try:
        features = [_extract_features(session_metrics)]
        raw_pred = float(model.predict(features)[0])
        latest = session_metrics[-1]
        current_max = float(latest["max_weight"])
        best_e1rm = max(float(m["best_e1rm"]) for m in session_metrics)
        recent_rpes = [m["avg_rpe"] for m in session_metrics[-3:] if m.get("avg_rpe") is not None]
        recent_avg_rpe = round(sum(recent_rpes) / len(recent_rpes), 2) if recent_rpes else None

        step = 2.5 if current_max >= 20.0 else 1.0
        rec_weight = max(0.0, _round_to_step(raw_pred, step=step))

        if rec_weight < current_max - 0.5:
            status = "deload"
            reps_range = "8-10"
            rationale = (
                f"Model predicts a recovery load of {rec_weight}kg vs. "
                f"{current_max}kg last session to manage accumulated fatigue."
            )
        elif rec_weight > current_max + 0.5:
            status = "progress"
            reps_range = "6-10"
            rationale = (
                f"Model projects readiness to step up from {current_max}kg "
                f"to {rec_weight}kg based on your recent training trend."
            )
        else:
            status = "hold"
            reps_range = "8-12"
            rationale = (
                f"Model recommends holding {rec_weight}kg to consolidate reps "
                f"at your current strength level."
            )

        return ExerciseRecommendationResponse(
            exercise_id=exercise_id,
            exercise_name=exercise_name,
            status=status,
            source="ml_model",
            recommended_weight=rec_weight,
            recommended_reps_range=reps_range,
            estimated_1rm=best_e1rm,
            recent_avg_rpe=recent_avg_rpe,
            rationale=rationale,
        )
    except Exception:
        return None


def build_exercise_recommendation(
    exercise_id: int,
    exercise_name: str,
    session_metrics: list[dict],
) -> ExerciseRecommendationResponse:
    if not session_metrics:
        return ExerciseRecommendationResponse(
            exercise_id=exercise_id,
            exercise_name=exercise_name,
            status="insufficient_data",
            source="heuristic_coach",
            recommended_weight=None,
            recommended_reps_range="8-12",
            estimated_1rm=None,
            recent_avg_rpe=None,
            rationale="Log at least one session for this exercise to get a progression target.",
        )

    ml_response = _predict_with_ml(exercise_id, exercise_name, session_metrics)
    if ml_response is not None:
        return ml_response

    latest = session_metrics[-1]
    prev = session_metrics[-2] if len(session_metrics) >= 2 else None
    recent_rpes = [m["avg_rpe"] for m in session_metrics[-3:] if m["avg_rpe"] is not None]
    recent_avg_rpe = round(sum(recent_rpes) / len(recent_rpes), 2) if recent_rpes else None

    current_max = float(latest["max_weight"])
    best_e1rm = max(float(m["best_e1rm"]) for m in session_metrics)

    # Check for fatigue / plateau across recent sessions:
    # e.g., high average RPE (>= 9.0) or max weight/volume dropping vs previous session
    high_rpe = (latest["avg_rpe"] is not None and latest["avg_rpe"] >= 9.0) or (
        recent_avg_rpe is not None and recent_avg_rpe >= 9.0 and len(session_metrics) >= 2
    )
    weight_dropped = prev is not None and latest["max_weight"] < prev["max_weight"]

    if high_rpe and weight_dropped:
        deload_weight = max(0.0, _round_to_step(current_max * 0.90))
        return ExerciseRecommendationResponse(
            exercise_id=exercise_id,
            exercise_name=exercise_name,
            status="deload",
            source="heuristic_coach",
            recommended_weight=deload_weight,
            recommended_reps_range="8-10",
            estimated_1rm=best_e1rm,
            recent_avg_rpe=recent_avg_rpe,
            rationale=(
                f"Recent RPE is elevated ({recent_avg_rpe}) and top weight dipped from "
                f"{prev['max_weight']}kg to {current_max}kg; try ~{deload_weight}kg to recover."
            ),
        )

    # Comfortable effort -> progressive overload step
    if latest["avg_rpe"] is None or latest["avg_rpe"] <= 8.0:
        inc = 2.5 if current_max >= 20.0 else 1.0
        next_weight = _round_to_step(current_max + inc, step=inc)
        rpe_note = f" (avg RPE {latest['avg_rpe']})" if latest["avg_rpe"] is not None else ""
        return ExerciseRecommendationResponse(
            exercise_id=exercise_id,
            exercise_name=exercise_name,
            status="progress",
            source="heuristic_coach",
            recommended_weight=next_weight,
            recommended_reps_range="6-10",
            estimated_1rm=best_e1rm,
            recent_avg_rpe=recent_avg_rpe,
            rationale=f"Last top set hit {current_max}kg{rpe_note}; step up to {next_weight}kg.",
        )

    # Moderate-to-hard effort (RPE > 8.0) -> hold load and build reps
    return ExerciseRecommendationResponse(
        exercise_id=exercise_id,
        exercise_name=exercise_name,
        status="hold",
        source="heuristic_coach",
        recommended_weight=current_max,
        recommended_reps_range="8-12",
        estimated_1rm=best_e1rm,
        recent_avg_rpe=recent_avg_rpe,
        rationale=f"Last session was hard (RPE {latest['avg_rpe']}); hold {current_max}kg and aim for clean reps.",
    )