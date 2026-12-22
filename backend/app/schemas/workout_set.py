from typing import Optional
from pydantic import Field
from sqlmodel import SQLModel


class WorkoutSetCreate(SQLModel):
    client_id: str | None = None
    exercise_id: int = Field(gt=0, le=2147483647)
    set_number: int = Field(gt=0, le=2147483647)
    weight: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    duration_seconds: int | None = Field(default=None, gt=0, le=2147483647)
    reps: int | None = Field(default=None, gt=0, le=2147483647)
    rpe: Optional[float] = Field(default=None, ge=1, le=10)


class WorkoutSetRead(SQLModel):
    client_id: str | None = None
    id: int
    exercise_id: int
    set_number: int
    weight: float
    reps: int | None = None
    duration_seconds: int | None = None
    rpe: Optional[float] = None
