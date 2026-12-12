from typing import Optional, TYPE_CHECKING
from sqlalchemy import CheckConstraint, UniqueConstraint
from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from app.models.session import WorkoutSession
    from app.models.exercise import Exercise


class WorkoutSet(SQLModel, table=True):
    __table_args__ = (
        CheckConstraint("set_number > 0 AND reps > 0 AND weight >= 0 AND rpe BETWEEN 1 AND 10",
                        name="ck_workoutset_values"),
        UniqueConstraint("session_id", "exercise_id", "set_number", name="uq_session_exercise_set"),
    )
    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: int = Field(foreign_key="workoutsession.id", index=True)
    exercise_id: int = Field(foreign_key="exercise.id", index=True)
    set_number: int
    weight: float
    reps: int
    rpe: Optional[float] = None

    session: "WorkoutSession" = Relationship(back_populates="sets")
    exercise: "Exercise" = Relationship(back_populates="sets")