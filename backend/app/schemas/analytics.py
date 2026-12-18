import datetime
from sqlmodel import SQLModel
from typing import Literal, Optional
from pydantic import BaseModel


class ExerciseProgressPoint(SQLModel):
    session_id: int
    date: datetime.date
    max_weight: float
    total_volume: float   # sum of (weight * reps) across all sets that day
    total_seconds: int = 0
    total_sets: int


class ExerciseProgressResponse(SQLModel):
    exercise_id: int
    exercise_name: str
    history: list[ExerciseProgressPoint]
    personal_best_weight: float

class ExerciseRecommendationResponse(BaseModel):
    exercise_id: int
    exercise_name: str
    status: Literal["progress", "hold", "deload", "insufficient_data"]
    source: Literal["heuristic_coach", "ml_model"]
    latest_weight: float | None = None
    latest_reps: int | None = None
    recommended_weight: Optional[float] = None
    recommended_reps_range: Optional[str] = None
    estimated_1rm: Optional[float] = None
    recent_avg_rpe: Optional[float] = None
    rationale: str