from sqlmodel import Session, select
from app.models.workout_set import WorkoutSet
from app.models.session import WorkoutSession
from app.models.exercise import Exercise
from app.schemas.analytics import ExerciseProgressPoint, ExerciseProgressResponse


def get_exercise_progress(db: Session, exercise_id: int, user_id: int) -> ExerciseProgressResponse | None:
    exercise = db.get(Exercise, exercise_id)
    if not exercise:
        return None

    statement = (
        select(WorkoutSet, WorkoutSession)
        .join(WorkoutSession, WorkoutSet.session_id == WorkoutSession.id)
        .where(WorkoutSet.exercise_id == exercise_id)
        .where(WorkoutSession.user_id == user_id)
        .order_by(WorkoutSession.date, WorkoutSession.id)
    )
    rows = db.exec(statement).all()

    if not rows:
        return ExerciseProgressResponse(
            exercise_id=exercise.id,
            exercise_name=exercise.name,
            history=[],
            personal_best_weight=0.0,
        )

    sessions_map: dict[int, dict] = {}
    for workout_set, workout_session in rows:
        if workout_session.id not in sessions_map:
            sessions_map[workout_session.id] = {
                "session_id": workout_session.id,
                "date": workout_session.date,
                "max_weight": 0.0,
                "total_volume": 0.0,
                "total_sets": 0,
            }
        entry = sessions_map[workout_session.id]
        entry["max_weight"] = max(entry["max_weight"], workout_set.weight)
        entry["total_volume"] += workout_set.weight * (workout_set.reps or 0)
        entry["total_seconds"] = entry.get("total_seconds", 0) + (workout_set.duration_seconds or 0)
        entry["total_sets"] += 1

    history = [ExerciseProgressPoint(**data) for data in sessions_map.values()]
    personal_best = max(point.max_weight for point in history)

    return ExerciseProgressResponse(
        exercise_id=exercise.id,
        exercise_name=exercise.name,
        history=history,
        personal_best_weight=personal_best,
    )


def get_exercise_session_metrics(db: Session, exercise_id: int, user_id: int) -> tuple[str, list[dict]] | None:
    """Return (exercise_name, per_session_metrics) ordered chronologically."""
    exercise = db.get(Exercise, exercise_id)
    if not exercise:
        return None

    statement = (
        select(WorkoutSet, WorkoutSession)
        .join(WorkoutSession, WorkoutSet.session_id == WorkoutSession.id)
        .where(WorkoutSet.exercise_id == exercise_id)
        .where(WorkoutSession.user_id == user_id)
        .where(WorkoutSet.reps.is_not(None))
        .order_by(WorkoutSession.date, WorkoutSession.id, WorkoutSet.set_number)
    )
    rows = db.exec(statement).all()

    sessions_map: dict[int, dict] = {}
    for workout_set, workout_session in rows:
        if workout_session.id not in sessions_map:
            sessions_map[workout_session.id] = {
                "session_id": workout_session.id,
                "date": workout_session.date,
                "max_weight": 0.0,
                "best_e1rm": 0.0,
                "total_volume": 0.0,
                "total_reps": 0,
                "total_sets": 0,
                "rpes": [],
            }
        entry = sessions_map[workout_session.id]
        w = workout_set.weight
        r = workout_set.reps
        e1rm = w * (1.0 + r / 30.0) if r > 0 else w

        if w > entry["max_weight"] or (w == entry["max_weight"] and r > entry.get("top_reps", 0)):
            entry["max_weight"] = w
            entry["top_reps"] = r
        entry["best_e1rm"] = max(entry["best_e1rm"], e1rm)
        entry["total_volume"] += w * r
        entry["total_reps"] += r
        entry["total_sets"] += 1
        if workout_set.rpe is not None:
            entry["rpes"].append(workout_set.rpe)

    metrics: list[dict] = []
    for item in sessions_map.values():
        rpes = item.pop("rpes")
        item["avg_rpe"] = round(sum(rpes) / len(rpes), 2) if rpes else None
        item["best_e1rm"] = round(item["best_e1rm"], 1)
        item["total_volume"] = round(item["total_volume"], 1)
        metrics.append(item)

    return exercise.name, metrics
