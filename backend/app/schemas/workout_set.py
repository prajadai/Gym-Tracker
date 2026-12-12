from typing import Optional
from pydantic import Field
from sqlmodel import SQLModel


class WorkoutSetCreate(SQLModel):
    exercise_id: int = Field(gt=0, le=2147483647)
    set_number: int = Field(gt=0, le=2147483647)
    weight: float = Field(ge=0, allow_inf_nan=False)
    reps: int = Field(gt=0, le=2147483647)
    rpe: Optional[float] = Field(default=None, ge=1, le=10)


class WorkoutSetRead(SQLModel):
    id: int
    exercise_id: int
    set_number: int
    weight: float
    reps: int
    rpe: Optional[float] = None
