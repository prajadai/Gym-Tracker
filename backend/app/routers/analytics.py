from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session
from app.database import get_session
from app.schemas.analytics import ExerciseProgressResponse,  ExerciseRecommendationResponse
from app.crud import analytics as analytics_crud
from app.services.ml_coach import build_exercise_recommendation
from app.auth.dependencies import get_current_user
from app.models.user import User

router = APIRouter()

@router.get("/progress/{exercise_id}", response_model=ExerciseProgressResponse)
def get_exercise_progress(
    exercise_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    result = analytics_crud.get_exercise_progress(db, exercise_id, current_user.id)
    if not result:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return result


@router.get("/recommendation/{exercise_id}", response_model=ExerciseRecommendationResponse)
def get_exercise_recommendation(
    exercise_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    metrics_result = analytics_crud.get_exercise_session_metrics(db, exercise_id, current_user.id)
    if not metrics_result:
        raise HTTPException(status_code=404, detail="Exercise not found")

    exercise_name, session_metrics = metrics_result
    recommendation = build_exercise_recommendation(exercise_id, exercise_name, session_metrics)
    if session_metrics:
        latest = session_metrics[-1]
        recommendation.latest_weight = latest["max_weight"]
        recommendation.latest_reps = latest["top_reps"]
    return recommendation
