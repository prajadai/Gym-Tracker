import datetime
from zoneinfo import ZoneInfo
from typing import Optional
from typing import Annotated
from pydantic import Field, StringConstraints, field_validator
from sqlmodel import SQLModel


WorkoutName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class SessionRename(SQLModel):
    name: WorkoutName


class SessionCreate(SQLModel):
    date: datetime.date
    name: Optional[WorkoutName] = None
    notes: Optional[str] = Field(default=None, max_length=2000)


    @field_validator("date")
    @classmethod
    def validate_workout_date(cls, value: datetime.date) -> datetime.date:
        if value > datetime.datetime.now(ZoneInfo("Asia/Kathmandu")).date():
            raise ValueError("Choose today or an earlier workout date")
        return value


class SessionRead(SQLModel):
    id: int
    date: datetime.date
    name: Optional[WorkoutName] = None
    notes: Optional[str] = None


class SetInGroup(SQLModel):
    client_id: str | None = None
    id: int
    set_number: int
    weight: float
    reps: int | None = None
    duration_seconds: int | None = None
    rpe: Optional[float] = None


class ExerciseGroup(SQLModel):
    exercise_id: int
    exercise_name: str
    muscle_group: Optional[str] = None
    sets: list[SetInGroup]

class SessionReadGrouped(SessionRead):
    total_exercises: int
    total_sets: int
    exercises: list[ExerciseGroup] = []
